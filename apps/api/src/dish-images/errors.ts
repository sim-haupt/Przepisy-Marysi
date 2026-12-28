import type { DishImageErrorCode } from "@przepisy/shared";

/** An expected failure. Its code decides whether the job runs again. */
export class DishImageError extends Error {
  override name = "DishImageError";

  constructor(
    readonly code: DishImageErrorCode,
    /** For the log. Never quotes a recipe. */
    message: string,
  ) {
    super(message);
  }
}

/**
 * How often a job may begin before a failure of this kind is final. The user is waiting for it,
 * and failures after which OpenAI may have charged for an image are repeated once at most.
 */
export const MAX_ATTEMPTS: Record<DishImageErrorCode, number> = {
  SERVICE_UNAVAILABLE: 4,
  TIMED_OUT: 2,
  RESULT_INVALID: 2,
  STORAGE_UNAVAILABLE: 2,
  INTERRUPTED: 2,
  INTERNAL_ERROR: 2,
  // The same request would fail in the same way.
  REFUSED: 1,
  REQUEST_REJECTED: 1,
  NOT_CONFIGURED: 1,
  QUOTA_EXHAUSTED: 1,
  CANCELLED: 1,
};
