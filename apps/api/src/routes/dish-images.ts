import {
  acceptDishImage,
  type Database,
  discardDishImages,
  type DishImageJob,
  listDishImages,
} from "@przepisy/database";
import {
  acceptDishImageEndpoint,
  type DishImage,
  dishImageErrorSchema,
  dishImagesEndpoint,
  discardDishImagesEndpoint,
  startDishImageEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import type { DishImageService } from "../dish-images/dish-image-service";
import { AppError } from "../lib/app-error";
import { createRateLimit } from "../lib/rate-limit";
import { toPhoto } from "../photos/photo-response";
import { unusedUntil } from "../photos/photo-service";
import type { ZodTypeProvider } from "../plugins/validation";

/** Far more than anyone needs who looks at each image, and a brake for a mistake in the app. */
const STARTS_PER_MINUTE = 10;

/**
 * Images of dishes made by AI. All routes are closed to unauthorized devices by default. None
 * of them changes a recipe: an accepted image gets into one when the recipe is saved with it.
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

  routes.route({
    method: startDishImageEndpoint.method,
    url: startDishImageEndpoint.path,
    schema: {
      body: startDishImageEndpoint.body,
      response: { 200: startDishImageEndpoint.response },
    },
    preHandler: limitStarts,
    handler: async ({ body }) => {
      if (!dishImages) {
        throw new AppError("DISH_IMAGES_UNAVAILABLE", "OPENAI_API_KEY is not set");
      }
      await dishImages.start(body);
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
