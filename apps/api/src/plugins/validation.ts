import { toErrorIssues } from "@przepisy/shared";
import type { FastifyInstance, FastifyTypeProvider } from "fastify";
import type { z } from "zod";
import { AppError } from "../lib/app-error";

/** Gives routes request and response types taken from their Zod schemas. */
export interface ZodTypeProvider extends FastifyTypeProvider {
  validator: this["schema"] extends z.ZodType ? z.output<this["schema"]> : unknown;
  serializer: this["schema"] extends z.ZodType ? z.input<this["schema"]> : unknown;
}

/** Lets routes declare Zod schemas for requests and responses. */
export function useZodSchemas(app: FastifyInstance) {
  app.setValidatorCompiler<z.ZodType>(({ schema }) => (data) => {
    const result = schema.safeParse(data);
    if (result.success) return { value: result.data };
    return {
      error: new AppError("VALIDATION_FAILED", "The request is not valid", {
        issues: toErrorIssues(result.error),
      }),
    };
  });

  // Parsing also drops fields missing from the schema, so they cannot leak out.
  app.setSerializerCompiler<z.ZodType>(
    ({ schema }) =>
      (data) =>
        JSON.stringify(schema.parse(data)),
  );
}
