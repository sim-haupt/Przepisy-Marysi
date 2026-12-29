import { z } from "zod";

/**
 * Stable, machine-readable error codes. The API never sends text meant for the user:
 * the web app translates each code into a Polish message.
 */
export const errorCodeSchema = z.enum([
  "VALIDATION_FAILED",
  "BAD_REQUEST",
  "DEVICE_NOT_AUTHORIZED",
  "SETUP_LINK_INVALID",
  /** The link in the email is unknown or older than a week. */
  "GRANT_LINK_INVALID",
  /** The API has no address of the owner or no key for sending email. */
  "ACCESS_REQUESTS_UNAVAILABLE",
  /** The email service did not accept the message. */
  "EMAIL_NOT_SENT",
  "FORBIDDEN",
  "NOT_FOUND",
  "VERSION_CONFLICT",
  "NAME_TAKEN",
  "PAYLOAD_TOO_LARGE",
  /** The file is not one of the supported kinds of images. */
  "PHOTO_UNSUPPORTED",
  /** The file cannot be read as an image. */
  "PHOTO_DAMAGED",
  /** The image has more pixels than the API accepts. */
  "PHOTO_DIMENSIONS_TOO_LARGE",
  "RATE_LIMITED",
  "DATABASE_UNAVAILABLE",
  "STORAGE_UNAVAILABLE",
  /** The API has no key for OpenAI. */
  "RECOGNITION_UNAVAILABLE",
  /** The API has no key for OpenAI. */
  "DISH_IMAGES_UNAVAILABLE",
  /** The file is larger than the API accepts as a copy of the cookbook. */
  "BACKUP_TOO_LARGE",
  /** The server has no room for the uploaded copy. */
  "BACKUP_NO_SPACE",
  /** Recipes are being restored right now. */
  "RESTORATION_RUNNING",
  /** The uploaded copy is gone, or not at the step that the request expects. */
  "RESTORATION_LOST",
  "INTERNAL_ERROR",
]);

export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorIssueSchema = z.object({
  path: z.string(),
  message: z.string(),
});

export type ErrorIssue = z.infer<typeof errorIssueSchema>;

/** The body of every unsuccessful API response. */
export const errorResponseSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    /** English text for developers and logs. Never show it to the user. */
    message: z.string(),
    requestId: z.string(),
    issues: z.array(errorIssueSchema).optional(),
  }),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export function toErrorIssues(error: z.ZodError): ErrorIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}
