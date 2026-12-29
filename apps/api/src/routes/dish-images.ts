import {
  acceptDishImage,
  type Database,
  discardDishImages,
  getDishImageRun,
  type DishImageJob,
  listDishImages,
  stopDishImageRuns,
} from "@przepisy/database";
import {
  acceptDishImageEndpoint,
  type DishImage,
  dishImageErrorSchema,
  dishImagesEndpoint,
  discardDishImagesEndpoint,
  missingDishImagesEndpoint,
  missingDishImagesSchema,
  startDishImageEndpoint,
  startMissingDishImagesEndpoint,
  stopMissingDishImagesEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import type { DishImageService } from "../dish-images/dish-image-service";
import { AppError } from "../lib/app-error";
import { createRateLimit } from "../lib/rate-limit";
import { toPhoto } from "../photos/photo-response";
import { unusedUntil } from "../photos/photo-service";
import type { ZodTypeProvider } from "../plugins/validation";

/** How long the result of a finished run is shown. */
const RUN_SHOWN_MS = 24 * 60 * 60_000;

/** Far more than anyone needs who looks at each image, and a brake for a mistake in the app. */
const STARTS_PER_MINUTE = 10;

/**
 * Images of dishes made by AI. All routes are closed to unauthorized devices by default. An
 * accepted image gets into a recipe when the recipe is saved with it. Only a run for all recipes
 * without a photograph fills them by itself.
 */
export function dishImageRoutes(
  app: FastifyInstance,
  {
    client,
    dishImages,
  }: Pick<Database, "client"> & { dishImages: DishImageService | undefined },
) {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const limitStarts = createRateLimit(
    app,
    "dish-images",
    STARTS_PER_MINUTE,
    (request) => request.deviceId ?? "",
  );
  const imagesOf = async (recipeId: string) => ({
    images: (await listDishImages(client, recipeId)).map(toDishImage),
  });

  const available = () => {
    if (dishImages) return dishImages;
    throw new AppError("DISH_IMAGES_UNAVAILABLE", "OPENAI_API_KEY is not set");
  };
  const missingImages = async () =>
    missingDishImagesSchema.parse(
      await getDishImageRun(client, new Date(Date.now() - RUN_SHOWN_MS)),
    );

  routes.route({
    method: startDishImageEndpoint.method,
    url: startDishImageEndpoint.path,
    schema: {
      body: startDishImageEndpoint.body,
      response: { 200: startDishImageEndpoint.response },
    },
    preHandler: limitStarts,
    handler: async ({ body }) => {
      await available().start(body);
      return imagesOf(body.recipeId);
    },
  });

  routes.route({
    method: dishImagesEndpoint.method,
    url: dishImagesEndpoint.path,
    schema: {
      querystring: dishImagesEndpoint.query,
      response: { 200: dishImagesEndpoint.response },
    },
    handler: ({ query }) => imagesOf(query.recipeId),
  });

  routes.route({
    method: acceptDishImageEndpoint.method,
    url: acceptDishImageEndpoint.path,
    schema: {
      params: acceptDishImageEndpoint.params,
      body: acceptDishImageEndpoint.body,
      response: { 200: acceptDishImageEndpoint.response },
    },
    handler: async ({ params }) =>
      toPhoto(await acceptDishImage(client, params.id, unusedUntil())),
  });

  routes.route({
    method: discardDishImagesEndpoint.method,
    url: discardDishImagesEndpoint.path,
    schema: {
      body: discardDishImagesEndpoint.body,
      response: { 200: discardDishImagesEndpoint.response },
    },
    handler: async ({ body }) => {
      await discardDishImages(client, body.recipeId);
      return imagesOf(body.recipeId);
    },
  });

  routes.route({
    method: missingDishImagesEndpoint.method,
    url: missingDishImagesEndpoint.path,
    schema: { response: { 200: missingDishImagesEndpoint.response } },
    handler: missingImages,
  });

  routes.route({
    method: startMissingDishImagesEndpoint.method,
    url: startMissingDishImagesEndpoint.path,
    schema: {
      body: startMissingDishImagesEndpoint.body,
      response: { 200: startMissingDishImagesEndpoint.response },
    },
    preHandler: limitStarts,
    handler: async ({ body }) => {
      await available().startRun(body.id);
      return missingImages();
    },
  });

  routes.route({
    method: stopMissingDishImagesEndpoint.method,
    url: stopMissingDishImagesEndpoint.path,
    schema: {
      body: stopMissingDishImagesEndpoint.body,
      response: { 200: stopMissingDishImagesEndpoint.response },
    },
    handler: async () => {
      await stopDishImageRuns(client);
      return missingImages();
    },
  });
}

/** The web app does not learn the prompt or the model, which are kept only for the record. */
function toDishImage({ id, status, errorCode, asset }: DishImageJob): DishImage {
  return {
    id,
    status,
    errorCode: errorCode === null ? null : dishImageErrorSchema.parse(errorCode),
    photo: asset && toPhoto(asset),
  };
}
