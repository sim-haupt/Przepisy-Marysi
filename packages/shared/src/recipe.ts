import { z } from "zod";

/*
 * Every field is required, even when it is empty. Saving replaces the whole content, so a
 * forgotten field must be an error and not an instruction to erase something.
 *
 * Spaces and line breaks around a text are removed. Nothing inside it is changed.
 */

const text = (maxLength: number) => z.string().trim().min(1).max(maxLength);

export const recipeStatusSchema = z.enum(["DRAFT", "PUBLISHED"]);

export type RecipeStatus = z.infer<typeof recipeStatusSchema>;

export const ingredientGroupSchema = z.object({
  /** Null for a group without a heading. */
  name: text(200).nullable(),
  /** Natural text in order: "300 g mąki pszennej", "szczypta soli". */
  ingredients: z.array(text(500)).max(200),
});

const recipeText = {
  name: text(200).nullable(),
  ingredientGroups: z.array(ingredientGroupSchema).max(50),
  steps: z.array(text(10_000)).max(200),
  tips: z.array(text(10_000)).max(100),
};

/** A recipe found in photographs, before the user reviews it. */
export const importDraftContentSchema = z.object(recipeText);

export type ImportDraftContent = z.infer<typeof importDraftContentSchema>;

/** What the user can write in a recipe. A draft may be incomplete. */
export const recipeDraftSchema = z.object({
  ...recipeText,
  personalNotes: text(20_000).nullable(),
  categoryIds: z.array(z.uuid()),
  tagIds: z.array(z.uuid()),
});

export type RecipeContent = z.infer<typeof recipeDraftSchema>;

/** A complete recipe: it has a name, an ingredient and a preparation step. */
export const publishedRecipeSchema = recipeDraftSchema.extend({
  name: text(200),
  ingredientGroups: recipeText.ingredientGroups.refine(
    (groups) => groups.some((group) => group.ingredients.length > 0),
    { message: "At least one ingredient is required" },
  ),
  steps: recipeText.steps.min(1),
});
