import { z } from "zod";
import { MAX_LABEL_LENGTH, tagNameSchema } from "./names";
import { MAX_ORIGINAL_PHOTOS } from "./photos";

/*
 * Every field is required, even when it is empty. Saving replaces the whole content, so a
 * forgotten field must be an error and not an instruction to erase something.
 *
 * Spaces and line breaks around a text are removed. Nothing inside it is changed.
 */

const text = (maxLength: number) => z.string().trim().min(1).max(maxLength);

/** The longest texts, in characters. The form explains them before it sends anything. */
export const RECIPE_LIMITS = {
  name: 200,
  groupName: 200,
  ingredient: 500,
  step: 10_000,
  tip: 10_000,
  personalNotes: 20_000,
  tag: MAX_LABEL_LENGTH,
} as const;

export const recipeStatusSchema = z.enum(["DRAFT", "PUBLISHED"]);

export type RecipeStatus = z.infer<typeof recipeStatusSchema>;

export const ingredientGroupSchema = z.object({
  /** Null for a group without a heading. */
  name: text(RECIPE_LIMITS.groupName).nullable(),
  /** Natural text in order: "300 g mąki pszennej", "szczypta soli". */
  ingredients: z.array(text(RECIPE_LIMITS.ingredient)).max(200),
});

const recipeText = {
  name: text(RECIPE_LIMITS.name).nullable(),
  ingredientGroups: z.array(ingredientGroupSchema).max(50),
  steps: z.array(text(RECIPE_LIMITS.step)).max(200),
  tips: z.array(text(RECIPE_LIMITS.tip)).max(100),
};

/** A recipe found in photographs, before the user reviews it. */
export const importDraftContentSchema = z.object(recipeText);

export type ImportDraftContent = z.infer<typeof importDraftContentSchema>;

/** What the user can write in a recipe. A draft may be incomplete. */
export const recipeDraftSchema = z.object({
  ...recipeText,
  personalNotes: text(RECIPE_LIMITS.personalNotes).nullable(),
  categoryIds: z.array(z.uuid()),
  tagIds: z.array(z.uuid()),
});

export type RecipeContent = z.infer<typeof recipeDraftSchema>;

const hasIngredient = (groups: { ingredients: unknown[] }[]) =>
  groups.some((group) => group.ingredients.length > 0);

const NO_INGREDIENT = { message: "At least one ingredient is required" };

/** A complete recipe: it has a name, an ingredient and a preparation step. */
export const publishedRecipeSchema = recipeDraftSchema.extend({
  name: text(RECIPE_LIMITS.name),
  ingredientGroups: recipeText.ingredientGroups.refine(hasIngredient, NO_INGREDIENT),
  steps: recipeText.steps.min(1),
});

/**
 * A line with its identity. An id that belongs to the saved recipe is kept, so that later
 * features can refer to an ingredient or a step. Any other id is replaced by a new one.
 */
const line = (maxLength: number) =>
  z.object({ id: z.uuid().optional(), text: text(maxLength) });

/** A complete recipe as the form sends it. */
export const recipeInputSchema = publishedRecipeSchema.omit({ tagIds: true }).extend({
  ingredientGroups: z
    .array(
      z.object({
        id: z.uuid().optional(),
        name: ingredientGroupSchema.shape.name,
        ingredients: z.array(line(RECIPE_LIMITS.ingredient)).max(200),
      }),
    )
    .max(50)
    .refine(hasIngredient, NO_INGREDIENT),
  steps: z.array(line(RECIPE_LIMITS.step)).min(1).max(200),
  /** Names. A tag that does not exist yet is created together with the recipe. */
  tags: z.array(tagNameSchema).max(50),
  dishPhotoId: z.uuid().nullable(),
  /** In the order of the pages. */
  originalPhotoIds: z.array(z.uuid()).max(MAX_ORIGINAL_PHOTOS),
});

export type RecipeInput = z.infer<typeof recipeInputSchema>;
