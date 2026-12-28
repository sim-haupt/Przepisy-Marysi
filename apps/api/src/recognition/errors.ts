import type { RecognitionErrorCode } from "@przepisy/shared";

/** An expected failure of a recognition. Its code decides whether the job runs again. */
export class RecognitionError extends Error {
  override name = "RecognitionError";

  constructor(
    readonly code: RecognitionErrorCode,
    /** For the log. Never quotes a recipe. */
    message: string,
  ) {
    super(message);
  }
}

/**
 * How often a job may begin before a failure of this kind is final. Failures after which OpenAI
 * has already done the work are repeated once at most, because each attempt is charged.
 */
export const MAX_ATTEMPTS: Record<RecognitionErrorCode, number> = {
  SERVICE_UNAVAILABLE: 5,
  PHOTO_UNAVAILABLE: 5,
  INTERRUPTED: 5,
  INTERNAL_ERROR: 3,
  TIMED_OUT: 2,
  RESULT_INVALID: 2,
  RESULT_LOST: 2,
  // The same request would fail in the same way.
  RESULT_TOO_LONG: 1,
  REFUSED: 1,
  REQUEST_REJECTED: 1,
  NOT_CONFIGURED: 1,
  QUOTA_EXHAUSTED: 1,
};
