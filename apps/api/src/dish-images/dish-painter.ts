import OpenAI from "openai";
import type { ImagesResponse } from "openai/resources/images";
import type { Env } from "../env";
import { readOpenAIError } from "../lib/openai-error";
import { DishImageError } from "./errors";

/** Exactly 4:3 and as wide as the largest copy, so that the crop loses nothing. */
export const DISH_IMAGE_SIZE = "1600x1200";

/** An image of a high quality takes up to a few minutes. */
const TIMEOUT_MS = 4 * 60_000;

export type PainterSettings = Pick<Env, "OPENAI_IMAGE_MODEL" | "OPENAI_IMAGE_QUALITY"> & {
  OPENAI_API_KEY: string;
};

export type DishPainter = ReturnType<typeof createDishPainter>;

/**
 * The only code that asks OpenAI for images. It uses the Image API and not the image tool of the
 * Responses API, where another model would rewrite the prompt first.
 */
export function createDishPainter(
  settings: PainterSettings,
  { baseURL = "https://api.openai.com/v1" }: { baseURL?: string | undefined } = {},
) {
  const client = new OpenAI({
    apiKey: settings.OPENAI_API_KEY,
    baseURL,
    // The job decides when to try again, so that attempts do not multiply.
    maxRetries: 0,
    timeout: TIMEOUT_MS,
    // Its messages would bypass our own log.
    logLevel: "off",
  });

  return {
    model: settings.OPENAI_IMAGE_MODEL,
    quality: settings.OPENAI_IMAGE_QUALITY,

    /** Returns the file. `signal` gives up waiting, but the image may be charged all the same. */
    async paint(
      { model, quality, prompt }: { model: string; quality: string; prompt: string },
      signal: AbortSignal,
    ): Promise<{ file: Buffer; usage: { inputTokens: number; outputTokens: number } }> {
      let response: ImagesResponse;
      try {
        response = await client.images.generate(
          {
            model,
            quality: quality as PainterSettings["OPENAI_IMAGE_QUALITY"],
            prompt,
            size: DISH_IMAGE_SIZE,
            n: 1,
            background: "opaque",
            output_format: "jpeg",
            output_compression: 95,
          },
          { signal },
        );
      } catch (error) {
        throw toDishImageError(error);
      }
      const image = response.data?.[0]?.b64_json;
      if (!image) throw new DishImageError("RESULT_INVALID", "The answer has no image");
      return {
        file: Buffer.from(image, "base64"),
        usage: {
          inputTokens: response.usage?.input_tokens ?? 0,
          outputTokens: response.usage?.output_tokens ?? 0,
        },
      };
    },
  };
}

const REFUSALS = new Set(["moderation_blocked", "content_policy_violation"]);
const NO_MONEY = "billing_hard_limit_reached";

function toDishImageError(error: unknown): unknown {
  if (error instanceof OpenAI.APIConnectionTimeoutError) {
    return new DishImageError("TIMED_OUT", "OpenAI took too long");
  }
  const failure = readOpenAIError(error);
  if (!failure) return error;
  const { code } = error as { code?: string | null };
  if (code && REFUSALS.has(code)) return new DishImageError("REFUSED", failure.details);
  if (code === NO_MONEY) return new DishImageError("QUOTA_EXHAUSTED", failure.details);
  return new DishImageError(failure.code, failure.details);
}
