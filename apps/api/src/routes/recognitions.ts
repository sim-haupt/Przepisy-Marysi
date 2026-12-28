import {
  closeImport,
  type Database,
  excludeDraft,
  getImport,
  type Import,
  listOpenImports,
  replaceDrafts,
  reviewDraft,
  saveReviewedDrafts,
} from "@przepisy/database";
import {
  closeRecognitionEndpoint,
  excludeDraftEndpoint,
  importDraftContentSchema,
  openRecognitionsEndpoint,
  recipeInputSchema,
  type Recognition,
  type RecognitionDraft,
  recognitionEndpoint,
  recognitionErrorSchema,
  replaceDraftsEndpoint,
  retryRecognitionEndpoint,
  reviewDraftEndpoint,
  saveDraftsEndpoint,
  startRecognitionEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { AppError } from "../lib/app-error";
import { toPhoto } from "../photos/photo-response";
import type { ZodTypeProvider } from "../plugins/validation";
import type { RecognitionService } from "../recognition/recognition-service";
import { toDetails } from "./recipe-response";

/**
 * Reading recipes from photographs and text, and the review of the result. All routes are closed
 * to unauthorized devices by default. Only the last one creates recipes, from reviewed drafts.
 */
export function recognitionRoutes(
  app: FastifyInstance,
  {
    client,
    recognition,
  }: Pick<Database, "client"> & { recognition: RecognitionService | undefined },
) {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const service = () => {
    if (recognition) return recognition;
    throw new AppError("RECOGNITION_UNAVAILABLE", "OPENAI_API_KEY is not set");
  };

  routes.route({
    method: startRecognitionEndpoint.method,
    url: startRecognitionEndpoint.path,
    // Characters of a pasted text can need several bytes each.
    bodyLimit: 1024 * 1024,
    schema: {
      body: startRecognitionEndpoint.body,
      response: { 200: startRecognitionEndpoint.response },
    },
    handler: async ({ body: { id, source } }) =>
      toRecognition(await service().start(id, source)),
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

  routes.route({
    method: openRecognitionsEndpoint.method,
    url: openRecognitionsEndpoint.path,
    schema: {
      response: { 200: openRecognitionsEndpoint.response },
    },
    handler: async () => ({
      recognitions: (await listOpenImports(client)).map(toRecognition),
    }),
  });

  routes.route({
    method: retryRecognitionEndpoint.method,
    url: retryRecognitionEndpoint.path,
    schema: {
      params: retryRecognitionEndpoint.params,
      body: retryRecognitionEndpoint.body,
      response: { 200: retryRecognitionEndpoint.response },
    },
    handler: async ({ params }) => toRecognition(await service().retry(params.id)),
  });

  routes.route({
    method: closeRecognitionEndpoint.method,
    url: closeRecognitionEndpoint.path,
    schema: {
      params: closeRecognitionEndpoint.params,
      body: closeRecognitionEndpoint.body,
      response: { 200: closeRecognitionEndpoint.response },
    },
    handler: async ({ params }) => toRecognition(await closeImport(client, params.id)),
  });

  routes.route({
    method: replaceDraftsEndpoint.method,
    url: replaceDraftsEndpoint.path,
    schema: {
      params: replaceDraftsEndpoint.params,
      body: replaceDraftsEndpoint.body,
      response: { 200: replaceDraftsEndpoint.response },
    },
    handler: async ({ params, body }) =>
      toRecognition(await replaceDrafts(client, params.id, body)),
  });

  routes.route({
    method: reviewDraftEndpoint.method,
    url: reviewDraftEndpoint.path,
    schema: {
      params: reviewDraftEndpoint.params,
      body: reviewDraftEndpoint.body,
      response: { 200: reviewDraftEndpoint.response },
    },
    handler: async ({ params, body }) =>
      toRecognition(await reviewDraft(client, params.id, params.draftId, body)),
  });

  routes.route({
    method: excludeDraftEndpoint.method,
    url: excludeDraftEndpoint.path,
    schema: {
      params: excludeDraftEndpoint.params,
      body: excludeDraftEndpoint.body,
      response: { 200: excludeDraftEndpoint.response },
    },
    handler: async ({ params, body }) =>
      toRecognition(
        await excludeDraft(client, params.id, params.draftId, body.isExcluded),
      ),
  });

  routes.route({
    method: saveDraftsEndpoint.method,
    url: saveDraftsEndpoint.path,
    schema: {
      params: saveDraftsEndpoint.params,
      body: saveDraftsEndpoint.body,
      response: { 200: saveDraftsEndpoint.response },
    },
    handler: async ({ params, body: { draftIds, allowSimilar } }) => {
      const result = await saveReviewedDrafts(client, params.id, draftIds, {
        allowSimilar,
      });
      if (result.status === "similar") return result;
      return {
        status: "saved" as const,
        recognition: toRecognition(result.job),
        recipes: result.recipes.map(toDetails),
      };
    },
  });
}

function toRecognition(job: Import): Recognition {
  const assets = [job, ...job.drafts].flatMap(({ media }) =>
    media.map(({ asset }) => asset),
  );
  return {
    id: job.id,
    createdAt: job.createdAt.toISOString(),
    status: job.status,
    errorCode:
      job.errorCode === null ? null : recognitionErrorSchema.parse(job.errorCode),
    photoIds: job.media.map(({ assetId }) => assetId),
    photos: [...new Map(assets.map((asset) => [asset.id, asset])).values()].map(toPhoto),
    text: job.sourceText,
    warnings: job.warnings,
    drafts: job.drafts.map(({ id, status, media, content, review, recipeId }) => ({
      id,
      // `getImport` leaves the replaced ones out.
      status: status as RecognitionDraft["status"],
      photoIds: media.map(({ assetId }) => assetId),
      content: importDraftContentSchema.parse(content),
      review: review === null ? null : recipeInputSchema.parse(review),
      recipeId,
    })),
  };
}
