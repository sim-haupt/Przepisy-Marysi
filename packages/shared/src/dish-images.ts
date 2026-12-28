import { z } from "zod";
import { defineEndpoint } from "./contract";
import { photoSchema } from "./photos";
import { publishedRecipeSchema, recipeDraftSchema } from "./recipe";

/*
 * Photographs of dishes made by AI. Only the user starts one, and nothing changes in a recipe
 * until the user has looked at the image and accepted it. It runs as a job, because it can take
 * minutes.
 */

export const dishImageErrorSchema = z.enum([
  /** OpenAI cannot be reached, is overloaded or has failed. */
  "SERVICE_UNAVAILABLE",
  "TIMED_OUT",
  /** The answer contains no image that can be read. */
  "RESULT_INVALID",
  /** A filter of OpenAI refused the content. */
  "REFUSED",
  /** OpenAI does not accept the request, such as a setting. */
  "REQUEST_REJECTED",
  /** The key or the name of the model is wrong. */
  "NOT_CONFIGURED",
  "QUOTA_EXHAUSTED",
  /** The image was made, but could not be stored. */
  "STORAGE_UNAVAILABLE",
  /** The API stopped several times while it worked on this job. */
  "INTERRUPTED",
  /** The user did not want it any more before it was finished. */
  "CANCELLED",
  "INTERNAL_ERROR",
]);

export type DishImageErrorCode = z.infer<typeof dishImageErrorSchema>;

export const dishImageSchema = z.object({
  id: z.uuid(),
  status: z.enum([
    "QUEUED",
    "RUNNING",
    /** Failed for a reason that may pass. It runs again by itself. */
    "RETRYABLE",
    "SUCCEEDED",
    /** Failed for good. */
    "FAILED",
  ]),
  /** Why the last attempt failed. */
  errorCode: dishImageErrorSchema.nullable(),
  /** The finished image. */
  photo: photoSchema.nullable(),
});

export type DishImage = z.infer<typeof dishImageSchema>;

/** The images of one recipe that the user has neither accepted nor discarded, the newest last. */
const dishImagesSchema = z.object({ images: z.array(dishImageSchema) });

/** What the image is made from. The personal notes are not part of it. */
export const dishImageRecipeSchema = publishedRecipeSchema
  .pick({ name: true, ingredientGroups: true, tips: true })
  // The steps may still be missing while a recipe is being written.
  .extend({ steps: recipeDraftSchema.shape.steps });

export type DishImageRecipe = z.infer<typeof dishImageRecipeSchema>;

/**
 * Asks for a new image. While one of the same recipe is on its way, that one is returned and no
 * second one starts.
 */
export const startDishImageEndpoint = defineEndpoint({
  method: "POST",
  path: "/dish-images",
  body: z.object({
    /** Chosen by the caller, so that a repeated request cannot start a second image. */
    id: z.uuid(),
    /** The recipe, or the id that an unfinished form will be saved under. */
    recipeId: z.uuid(),
    recipe: dishImageRecipeSchema,
  }),
  response: dishImagesSchema,
});

export const dishImagesEndpoint = defineEndpoint({
  method: "GET",
  path: "/dish-images",
  query: z.object({ recipeId: z.uuid() }),
  response: dishImagesSchema,
});

/**
 * Chooses an image and discards the others of the same recipe. It becomes part of the recipe
 * when the recipe is saved with it.
 */
export const acceptDishImageEndpoint = defineEndpoint({
  method: "POST",
  path: "/dish-images/:id/accept",
  params: z.object({ id: z.uuid() }),
  body: z.object({}),
  response: photoSchema,
});

/** Stops and discards all images of a recipe that were not accepted. */
export const discardDishImagesEndpoint = defineEndpoint({
  method: "POST",
  path: "/dish-images/discard",
  body: z.object({ recipeId: z.uuid() }),
  response: dishImagesSchema,
});
