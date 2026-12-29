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
  GRANT_LINK_INVALID: 410,
  PAYLOAD_TOO_LARGE: 413,
  PHOTO_UNSUPPORTED: 415,
  PHOTO_DAMAGED: 422,
  PHOTO_DIMENSIONS_TOO_LARGE: 422,
  RATE_LIMITED: 429,
  DATABASE_UNAVAILABLE: 503,
  STORAGE_UNAVAILABLE: 503,
  ACCESS_REQUESTS_UNAVAILABLE: 503,
  EMAIL_NOT_SENT: 503,
  RECOGNITION_UNAVAILABLE: 503,
  DISH_IMAGES_UNAVAILABLE: 503,
  BACKUP_TOO_LARGE: 413,
  BACKUP_NO_SPACE: 507,
  RESTORATION_RUNNING: 409,
  RESTORATION_LOST: 409,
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
