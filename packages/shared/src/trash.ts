import { z } from "zod";
import { defineEndpoint } from "./contract";
import { photoSchema } from "./photos";

/** How long a deleted recipe can be brought back. */
export const TRASH_DAYS = 30;

const DAY_MS = 24 * 60 * 60_000;

/** When a recipe that was deleted at this time disappears for good. */
export const trashEnd = (deletedAt: Date) =>
  new Date(deletedAt.getTime() + TRASH_DAYS * DAY_MS);

const params = z.object({ id: z.uuid() });
const onlyId = z.object({ id: z.uuid() });

export const trashedRecipeSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** The dish, or else the first page of the original recipe. */
  photo: photoSchema.nullable(),
  deletedAt: z.iso.datetime(),
  /** Until then, the recipe can be restored. */
  deleteAfter: z.iso.datetime(),
});

export type TrashedRecipe = z.infer<typeof trashedRecipeSchema>;

/** Moves a recipe to the trash. Nothing of it is deleted. */
export const trashRecipeEndpoint = defineEndpoint({
  method: "DELETE",
  path: "/recipes/:id",
  params,
  response: onlyId,
});

/** The recipes in the trash, the last deleted one first. */
export const trashEndpoint = defineEndpoint({
  method: "GET",
  path: "/trash",
  response: z.object({ recipes: z.array(trashedRecipeSchema) }),
});

/** Puts a recipe back as it was. */
export const restoreRecipeEndpoint = defineEndpoint({
  method: "POST",
  path: "/trash/:id/restore",
  params,
  body: z.object({}),
  response: onlyId,
});

/** Deletes a recipe for good. Refuses one that is not in the trash. */
export const deleteForeverEndpoint = defineEndpoint({
  method: "DELETE",
  path: "/trash/:id",
  params,
  response: onlyId,
});
