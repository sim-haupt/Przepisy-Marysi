import { z } from "zod";
import { defineEndpoint } from "./contract";
import { categoriesEndpoint, tagsEndpoint } from "./labels";
import { recipeDetailsSchema } from "./recipe-collection";

/*
 * How a device keeps its own copy of the collection for the time without a connection. It
 * asks for the ids and versions of all recipes, compares them with what it has, and loads
 * only what is new or different. A recipe that is missing in the list has been deleted.
 */

/** A recipe in the copy. The date is needed to put recipes in order without the server. */
export const copiedRecipeSchema = recipeDetailsSchema.extend({
  createdAt: z.iso.datetime(),
});

export type CopiedRecipe = z.infer<typeof copiedRecipeSchema>;

/** Everything in the collection now, without the recipes themselves. */
export const collectionStateEndpoint = defineEndpoint({
  method: "GET",
  path: "/offline-copy",
  response: z.object({
    recipes: z.array(z.object({ id: z.uuid(), version: z.int().positive() })),
    ...categoriesEndpoint.response.shape,
    ...tagsEndpoint.response.shape,
  }),
});

export type CollectionState = z.infer<typeof collectionStateEndpoint.response>;

/** How many recipes a device asks for at once. More ids would make the address too long. */
export const COPIED_RECIPES_PER_REQUEST = 40;

/** Whole recipes. One that is no longer in the collection is missing in the answer. */
export const copiedRecipesEndpoint = defineEndpoint({
  method: "GET",
  path: "/offline-copy/recipes",
  query: z.object({
    id: z
      .union([z.uuid().transform((id) => [id]), z.array(z.uuid())])
      .refine((ids) => ids.length <= COPIED_RECIPES_PER_REQUEST),
  }),
  response: z.object({ recipes: z.array(copiedRecipeSchema) }),
});
