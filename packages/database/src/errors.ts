import type { ErrorIssue } from "@przepisy/shared";
import { Prisma } from "./generated/client";

/** The record does not exist, or a recipe is in the trash where an active one is needed. */
export class RecordNotFoundError extends Error {
  override name = "RecordNotFoundError";
}

/** The recipe changed since the caller read it. Saving would overwrite that change. */
export class VersionConflictError extends Error {
  override name = "VersionConflictError";
}

/** Another category or tag has the same name, apart from capitals and spaces. */
export class DuplicateNameError extends Error {
  override name = "DuplicateNameError";
}

/** A recipe or an import still uses the image. */
export class MediaInUseError extends Error {
  override name = "MediaInUseError";
}

/** The recipe lacks something that a published recipe needs. */
export class RecipeIncompleteError extends Error {
  override name = "RecipeIncompleteError";

  constructor(readonly issues: ErrorIssue[]) {
    super(`The recipe is not complete: ${issues.map(({ path }) => path).join(", ")}`);
  }
}

/** The user has not checked everything yet, so the import must not become a recipe. */
export class ReviewIncompleteError extends Error {
  override name = "ReviewIncompleteError";
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

export const isUniqueViolation = (error: unknown) => hasCode(error, "P2002");
export const isForeignKeyViolation = (error: unknown) => hasCode(error, "P2003");
