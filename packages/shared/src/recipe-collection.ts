import { z } from "zod";
import { defineEndpoint } from "./contract";
import { recipeInputSchema } from "./recipe";

/** How many recipes one request returns. Fills complete rows of two, three or four. */
export const RECIPES_PER_PAGE = 24;

export const recipeOrderSchema = z.enum(["edited", "name"]);

/** "edited" puts the last edited recipe first, "name" follows the Polish alphabet. */
export type RecipeOrder = z.infer<typeof recipeOrderSchema>;

/** What a list shows of a recipe. */
export const recipeSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  isFavourite: z.boolean(),
  /** Names, in the order that the user gave the categories. */
  categories: z.array(z.string()),
  /** Address of the dish photograph on this site. Null until photo storage exists. */
  photoUrl: z.string().nullable(),
});

export type RecipeSummary = z.infer<typeof recipeSummarySchema>;

const savedLineSchema = z.object({ id: z.uuid(), text: z.string() });

/** Everything the page of a recipe shows, and what its form starts with. */
export const recipeDetailsSchema = recipeSummarySchema.extend({
  /** Grows with every change. Saving names the version that it is based on. */
  version: z.int().positive(),
  categoryIds: z.array(z.uuid()),
  tags: z.array(z.string()),
  ingredientGroups: z.array(
    z.object({
      id: z.uuid(),
      name: z.string().nullable(),
      ingredients: z.array(savedLineSchema),
    }),
  ),
  steps: z.array(savedLineSchema),
  tips: z.array(z.string()),
  personalNotes: z.string().nullable(),
  /** Addresses of the photographed originals. Empty until photo storage exists. */
  originalPhotoUrls: z.array(z.string()),
});

export type RecipeDetails = z.infer<typeof recipeDetailsSchema>;

/** A recipe that may be the same as the one being added, with enough to compare them. */
const similarRecipeSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  ingredients: z.array(z.string()),
});

export type SimilarRecipe = z.infer<typeof similarRecipeSchema>;

const recipeIdSchema = z.object({ id: z.uuid() });

/** Published recipes outside the trash. */
export const recipesEndpoint = defineEndpoint({
  method: "GET",
  path: "/recipes",
  query: z.object({
    /** Every word has to occur in the name or in an ingredient. */
    search: z.string().trim().max(200).default(""),
    /** Recipes in any of these categories. A single one arrives without a list. */
    category: z
      .union([z.uuid().transform((id) => [id]), z.array(z.uuid()).max(100)])
      .default([]),
    favourites: z.literal("true").optional(),
    order: recipeOrderSchema.default("edited"),
    offset: z.coerce.number<string | number>().int().min(0).max(1_000_000).default(0),
  }),
  response: z.object({
    recipes: z.array(recipeSummarySchema),
    /** How many recipes match, on all pages together. */
    total: z.int().min(0),
  }),
});

export const recipeEndpoint = defineEndpoint({
  method: "GET",
  path: "/recipes/:id",
  params: recipeIdSchema,
  response: recipeDetailsSchema,
});

export const createRecipeEndpoint = defineEndpoint({
  method: "POST",
  path: "/recipes",
  body: z.object({
    /**
     * Chosen by the form when it opens. Sending the same recipe again, after a second tap
     * or a lost answer, therefore cannot create it twice.
     */
    id: z.uuid(),
    recipe: recipeInputSchema,
    /** The user has seen the similar recipes and wants to save anyway. */
    allowSimilar: z.boolean(),
  }),
  response: z.discriminatedUnion("status", [
    z.object({ status: z.literal("saved"), recipe: recipeDetailsSchema }),
    /** Nothing was saved. */
    z.object({ status: z.literal("similar"), similar: z.array(similarRecipeSchema) }),
  ]),
});

/** Fails with VERSION_CONFLICT if the recipe has changed since `version`. */
export const updateRecipeEndpoint = defineEndpoint({
  method: "PUT",
  path: "/recipes/:id",
  params: recipeIdSchema,
  body: z.object({ version: z.int().positive(), recipe: recipeInputSchema }),
  response: recipeDetailsSchema,
});

export const favouriteEndpoint = defineEndpoint({
  method: "PUT",
  path: "/recipes/:id/favourite",
  params: recipeIdSchema,
  body: z.object({ isFavourite: z.boolean() }),
  response: recipeSummarySchema,
});

export const categoriesEndpoint = defineEndpoint({
  method: "GET",
  path: "/categories",
  response: z.object({
    categories: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        /** False while choosing the category would lead to an empty list. */
        isUsed: z.boolean(),
      }),
    ),
  }),
});

export const tagsEndpoint = defineEndpoint({
  method: "GET",
  path: "/tags",
  response: z.object({ tags: z.array(z.object({ id: z.uuid(), name: z.string() })) }),
});
