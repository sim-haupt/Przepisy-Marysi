import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type {
  Response,
  ResponseInputContent,
  ResponseTextConfig,
} from "openai/resources/responses/responses";
import type { Env } from "../env";
import { RecognitionError } from "./errors";
import { extractionSchema } from "./extraction";
import { EXTRACTION_PROMPT } from "./prompt";

/** Sending 30 large photographs over a slow connection takes time. */
const SUBMIT_TIMEOUT_MS = 120_000;
const REQUEST_TIMEOUT_MS = 30_000;
/** Enough for the reasoning and the text of about 30 pages. */
const MAX_OUTPUT_TOKENS = 64_000;

const text: ResponseTextConfig = {
  format: zodTextFormat(extractionSchema, "recipe_extraction"),
  // OpenAI recommends this for transcription: the model paraphrases less.
  verbosity: "high",
};

export type Photo = { data: Buffer; mimeType: string };

export type ReaderInput = { photos: Photo[] } | { text: string };

export type Usage = { inputTokens: number; outputTokens: number };

export type RecipeReader = ReturnType<typeof createRecipeReader>;

export type ReaderSettings = Pick<Env, "OPENAI_MODEL" | "OPENAI_REASONING_EFFORT"> & {
  OPENAI_API_KEY: string;
};

/**
 * The only code that talks to OpenAI. A request runs in the background there and has an id, so
 * its result can be fetched again after a restart or a lost connection without paying twice.
 */
export function createRecipeReader(
  settings: ReaderSettings,
  { baseURL = "https://api.openai.com/v1" }: { baseURL?: string | undefined } = {},
) {
  const client = new OpenAI({
    apiKey: settings.OPENAI_API_KEY,
    baseURL,
    // The job decides when to try again, so that attempts do not multiply.
    maxRetries: 0,
    timeout: REQUEST_TIMEOUT_MS,
    // Its messages would bypass our own log.
    logLevel: "off",
  });

  return {
    model: settings.OPENAI_MODEL,

    /**
     * Sends the material, and returns the id of the request. `key` stays the same when it is
     * unclear whether an earlier attempt has arrived.
     */
    async submit(input: ReaderInput, key: string): Promise<string> {
      try {
        const { id } = await client.responses.create(
          {
            model: settings.OPENAI_MODEL,
            reasoning: { effort: settings.OPENAI_REASONING_EFFORT },
            instructions: EXTRACTION_PROMPT,
            input: [{ role: "user", content: toContent(input) }],
            text,
            max_output_tokens: MAX_OUTPUT_TOKENS,
            background: true,
            // Keeps the result until `forget`, also if the API is away for longer.
            store: true,
          },
          {
            timeout: SUBMIT_TIMEOUT_MS,
            // OpenAI does not document this header for the endpoint. It can only help.
            headers: { "Idempotency-Key": key },
          },
        );
        return id;
      } catch (error) {
        throw toRecognitionError(error);
      }
    },

    /** Returns the raw answer, or null while OpenAI is still working on it. */
    async fetch(responseId: string): Promise<{ answer: string; usage: Usage } | null> {
      let response: Response;
      try {
        response = await client.responses.retrieve(responseId);
      } catch (error) {
        if (error instanceof OpenAI.NotFoundError) {
          throw new RecognitionError("RESULT_LOST", "OpenAI does not know the request");
        }
        throw toRecognitionError(error);
      }
      return readResponse(response);
    },

    /** Stops a request that takes too long. */
    async cancel(responseId: string): Promise<void> {
      await client.responses.cancel(responseId);
    },

    /** Deletes the photographs and the result at OpenAI. */
    async forget(responseId: string): Promise<void> {
      await client.responses.delete(responseId);
    },
  };
}

function toContent(input: ReaderInput): ResponseInputContent[] {
  if ("text" in input) {
    return [
      { type: "input_text", text: "The recipe material is the following pasted text." },
      { type: "input_text", text: input.text },
    ];
  }
  return [
    {
      type: "input_text",
      text: `The recipe material is ${input.photos.length} photograph(s), in order.`,
    },
    ...input.photos.flatMap(({ data, mimeType }, index): ResponseInputContent[] => [
      { type: "input_text", text: `Photograph with index ${index}:` },
      {
        type: "input_image",
        image_url: `data:${mimeType};base64,${data.toString("base64")}`,
        // Small and faint handwriting is lost when the picture is reduced.
        detail: "original",
      },
    ]),
  ];
}

/** The request itself has ended without a usable result. */
export class RequestEndedError extends RecognitionError {
  override name = "RequestEndedError";
}

function readResponse(response: Response): { answer: string; usage: Usage } | null {
  const { status, error, incomplete_details: incomplete, usage } = response;
  switch (status) {
    case "queued":
    case "in_progress":
      return null;
    case "completed":
      break;
    case "incomplete":
      if (incomplete?.reason === "max_output_tokens") {
        throw new RequestEndedError("RESULT_TOO_LONG", "The answer was cut off");
      }
      if (incomplete?.reason === "content_filter") {
        throw new RequestEndedError("REFUSED", "A filter stopped the answer");
      }
      throw new RequestEndedError(
        "RESULT_INVALID",
        `The answer is incomplete: ${incomplete?.reason ?? "no reason given"}`,
      );
    case "failed": {
      const isTemporary =
        !error || error.code === "server_error" || error.code === "rate_limit_exceeded";
      const isRefused = error?.code.includes("policy");
      throw new RequestEndedError(
        isTemporary ? "SERVICE_UNAVAILABLE" : isRefused ? "REFUSED" : "REQUEST_REJECTED",
        `The request failed: ${error?.code ?? "no reason given"}`,
      );
    }
    default:
      throw new RequestEndedError("RESULT_LOST", `The request is ${status ?? "unknown"}`);
  }

  const isRefused = response.output.some(
    (item) =>
      item.type === "message" && item.content.some((part) => part.type === "refusal"),
  );
  if (isRefused) throw new RequestEndedError("REFUSED", "The model refused the content");
  return {
    answer: response.output_text,
    usage: {
      inputTokens: usage?.input_tokens ?? 0,
      outputTokens: usage?.output_tokens ?? 0,
    },
  };
}

function toRecognitionError(error: unknown): unknown {
  if (!(error instanceof OpenAI.APIError)) return error;
  const { status, code } = error as { status?: number; code?: string | null };
  const details = `OpenAI: ${status ?? "no answer"} ${code ?? ""} ${error.message}`;
  if (code === "insufficient_quota")
    return new RecognitionError("QUOTA_EXHAUSTED", details);
  if (status === undefined || status >= 500 || [408, 409, 429].includes(status)) {
    return new RecognitionError("SERVICE_UNAVAILABLE", details);
  }
  // Also an unknown model, which OpenAI answers with 404 or with 400 and this code.
  if ([401, 403, 404].includes(status) || code === "model_not_found") {
    return new RecognitionError("NOT_CONFIGURED", details);
  }
  return new RecognitionError("REQUEST_REJECTED", details);
}
