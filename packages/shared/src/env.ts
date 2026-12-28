import type { z } from "zod";
import { toErrorIssues } from "./errors";

export class EnvValidationError extends Error {
  override name = "EnvValidationError";
}

/**
 * Validates environment variables. The error lists the names of the bad variables but
 * never their values, because it ends up in build and server logs.
 *
 * An empty value counts as missing, as in a copied template line such as `KEY=`.
 */
export function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
): z.output<T> {
  const present = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value !== ""),
  );
  const result = schema.safeParse(present);
  if (result.success) return result.data;

  const lines = toErrorIssues(result.error).map(
    ({ path, message }) => `  - ${path}: ${message}`,
  );
  throw new EnvValidationError(`Invalid environment variables:\n${lines.join("\n")}`);
}
