import OpenAI from "openai";

/** What a failed request to OpenAI means, whatever it was about. */
export type OpenAIFailure = {
  code: "SERVICE_UNAVAILABLE" | "QUOTA_EXHAUSTED" | "NOT_CONFIGURED" | "REQUEST_REJECTED";
  /** For the log. */
  details: string;
};

/** Returns null for an error that does not come from OpenAI or from the way to it. */
export function readOpenAIError(error: unknown): OpenAIFailure | null {
  if (!(error instanceof OpenAI.APIError)) return null;
  const { status, code } = error as { status?: number; code?: string | null };
  const details = `OpenAI: ${status ?? "no answer"} ${code ?? ""} ${error.message}`;
  if (code === "insufficient_quota") return { code: "QUOTA_EXHAUSTED", details };
  if (status === undefined || status >= 500 || [408, 409, 429].includes(status)) {
    return { code: "SERVICE_UNAVAILABLE", details };
  }
  // Also an unknown model, which OpenAI answers with 404 or with 400 and this code.
  if ([401, 403, 404].includes(status) || code === "model_not_found") {
    return { code: "NOT_CONFIGURED", details };
  }
  return { code: "REQUEST_REJECTED", details };
}
