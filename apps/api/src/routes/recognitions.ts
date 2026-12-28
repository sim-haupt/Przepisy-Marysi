import { type Database, getImport, type Import } from "@przepisy/database";
import {
  importDraftContentSchema,
  type Recognition,
  recognitionEndpoint,
  recognitionErrorSchema,
  startRecognitionEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { AppError } from "../lib/app-error";
import type { ZodTypeProvider } from "../plugins/validation";
import type { RecognitionService } from "../recognition/recognition-service";

/**
 * Reading recipes from photographs and text. All routes are closed to unauthorized devices by
 * default. None of them creates a recipe.
 */
export function recognitionRoutes(
  app: FastifyInstance,
  {
    client,
    recognition,
  }: Pick<Database, "client"> & { recognition: RecognitionService | undefined },
) {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.route({
    method: startRecognitionEndpoint.method,
    url: startRecognitionEndpoint.path,
    // Characters of a pasted text can need several bytes each.
    bodyLimit: 1024 * 1024,
    schema: {
      body: startRecognitionEndpoint.body,
      response: { 200: startRecognitionEndpoint.response },
    },
    handler: async ({ body: { id, source } }) => {
      if (!recognition) {
        throw new AppError("RECOGNITION_UNAVAILABLE", "OPENAI_API_KEY is not set");
      }
      return toRecognition(await recognition.start(id, source));
    },
  });

  routes.route({
    method: recognitionEndpoint.method,
    url: recognitionEndpoint.path,
    schema: {
      params: recognitionEndpoint.params,
      response: { 200: recognitionEndpoint.response },
    },
    handler: async ({ params }) => toRecognition(await getImport(client, params.id)),
  });
}

function toRecognition(job: Import): Recognition {
  return {
    id: job.id,
    status: job.status,
    errorCode:
      job.errorCode === null ? null : recognitionErrorSchema.parse(job.errorCode),
    photoIds: job.media.map(({ assetId }) => assetId),
    text: job.sourceText,
    warnings: job.warnings,
    drafts: job.drafts.map(({ id, status, media, content }) => ({
      id,
      status,
      photoIds: media.map(({ assetId }) => assetId),
      content: importDraftContentSchema.parse(content),
    })),
  };
}
