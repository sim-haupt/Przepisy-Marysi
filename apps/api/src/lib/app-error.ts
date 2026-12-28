import type { ErrorCode, ErrorIssue } from "@przepisy/shared";

const STATUS_BY_CODE = {
  VALIDATION_FAILED: 400,
  BAD_REQUEST: 400,
  DEVICE_NOT_AUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  NAME_TAKEN: 409,
  SETUP_LINK_INVALID: 410,
  PAYLOAD_TOO_LARGE: 413,
  RATE_LIMITED: 429,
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
