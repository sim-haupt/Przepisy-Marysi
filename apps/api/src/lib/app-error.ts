import type { ErrorCode, ErrorIssue } from "@przepisy/shared";

const STATUS_BY_CODE = {
  VALIDATION_FAILED: 400,
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
  PAYLOAD_TOO_LARGE: 413,
  DATABASE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
} as const satisfies Record<ErrorCode, number>;

/** An expected failure. Throw it from any route and the error handler does the rest. */
export class AppError extends Error {
  override name = "AppError";
  readonly statusCode: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly options: { cause?: unknown; issues?: ErrorIssue[] } = {},
  ) {
    super(message, { cause: options.cause });
    this.statusCode = STATUS_BY_CODE[code];
  }
}
