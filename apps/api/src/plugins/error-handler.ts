import {
  DuplicateNameError,
  RecipeIncompleteError,
  RecordNotFoundError,
  ReviewIncompleteError,
  VersionConflictError,
} from "@przepisy/database";
import type { ErrorCode, ErrorResponse } from "@przepisy/shared";
import type { FastifyError, FastifyInstance } from "fastify";
import { AppError } from "../lib/app-error";

/** The only place where failures become HTTP responses. */
export function handleErrors(app: FastifyInstance) {
  app.setErrorHandler<FastifyError | AppError>((error, request, reply) => {
    const appError = toAppError(error);

    if (appError.statusCode >= 500) {
      request.log.error({ err: error, code: appError.code }, "request failed");
    } else {
      request.log.info(
        { code: appError.code, reason: error.message },
        "request rejected",
      );
    }

    const body: ErrorResponse = {
      error: {
        code: appError.code,
        message: appError.message,
        requestId: request.id,
        ...(appError.options.issues && { issues: appError.options.issues }),
      },
    };
    return reply.status(appError.statusCode).send(body);
  });

  app.setNotFoundHandler(() => {
    throw new AppError("NOT_FOUND", "This address does not exist");
  });
}

function toAppError(error: FastifyError | AppError): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof RecordNotFoundError) {
    return new AppError("NOT_FOUND", error.message, { cause: error });
  }
  if (error instanceof VersionConflictError) {
    return new AppError("VERSION_CONFLICT", error.message, { cause: error });
  }
  if (error instanceof DuplicateNameError) {
    return new AppError("NAME_TAKEN", error.message, { cause: error });
  }
  if (error instanceof ReviewIncompleteError) {
    return new AppError("VALIDATION_FAILED", error.message, { cause: error });
  }
  if (error instanceof RecipeIncompleteError) {
    const { issues } = error;
    return new AppError("VALIDATION_FAILED", error.message, { cause: error, issues });
  }

  // Fastify's own 4xx errors, such as malformed JSON or a body that is too large.
  const status = error.statusCode ?? 500;
  if (status >= 400 && status < 500) {
    const code: ErrorCode = status === 413 ? "PAYLOAD_TOO_LARGE" : "BAD_REQUEST";
    return new AppError(code, error.message, { cause: error });
  }

  // Anything else is a bug or an outage: log the details, but do not send them.
  return new AppError("INTERNAL_ERROR", "Unexpected server error", { cause: error });
}
