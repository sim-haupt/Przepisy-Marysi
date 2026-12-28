import { z } from "zod";
import { defineEndpoint } from "./contract";
import { recipeInputSchema } from "./recipe";

/** How many recipes one request returns. Fills complete rows of two, three or four. */
export const RECIPES_PER_PAGE = 24;

export const recipeOrderSchema = z.enum(["newest", "oldest", "name", "name-reversed"]);

/** By the date when a recipe was added, or by its name in the Polish alphabet. */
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

/** Ids in a query. A single one arrives without a list. */
const idListSchema = z
  .union([z.uuid().transform((id) => [id]), z.array(z.uuid()).max(100)])
  .default([]);

const searchTextSchema = z.string().trim().max(200);

/** Published recipes outside the trash. */
export const recipesEndpoint = defineEndpoint({
  method: "GET",
  path: "/recipes",
  query: z.object({
    /**
     * Every word has to occur in the name, an ingredient or a tag. Other forms of a word and
     * missing accents are found too, and misspelled words if nothing else is.
     */
    search: searchTextSchema.default(""),
    /** Recipes in any of these categories. */
    category: idListSchema,
    /** Recipes with any of these tags. */
    tag: idListSchema,
    favourites: z.literal("true").optional(),
    /** In a search, better matches still come first. */
    order: recipeOrderSchema.default("newest"),
    offset: z.coerce.number<string | number>().int().min(0).max(1_000_000).default(0),
  }),
  response: z.object({
    recipes: z.array(recipeSummarySchema),
    /** How many recipes match, on all pages together. */
    total: z.int().min(0),
  }),
});

const namedSchema = z.object({ id: z.uuid(), name: z.string() });

/** A few recipes, ingredients and tags that fit what has been typed so far. */
export const suggestionsEndpoint = defineEndpoint({
  method: "GET",
  path: "/search-suggestions",
  query: z.object({ text: searchTextSchema }),
  response: z.object({
    recipes: z.array(namedSchema),
    /** Short names, such as "Sok jabłkowy". Searching for one finds its recipes. */
    ingredients: z.array(z.string()),
    tags: z.array(namedSchema),
  }),
});

export type SearchSuggestions = z.infer<typeof suggestionsEndpoint.response>;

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
