import { z } from "zod";
import { recipeFormSchema } from "./recipe-form";

/*
 * Unfinished forms, kept in this browser until they are saved. localStorage and not
 * IndexedDB, because it writes at once: also when the page closes in the same moment.
 */

const draftSchema = z.object({
  form: recipeFormSchema,
  /** The id that the new recipe will get, or the id of the recipe being edited. */
  recipeId: z.uuid(),
  /** Version and fingerprint of the recipe when its form opened. Null for a new recipe. */
  base: z.object({ version: z.int().positive(), fingerprint: z.string() }).nullable(),
});

export type RecipeDraft = z.infer<typeof draftSchema>;

const PREFIX = "recipe-draft:";

/** There is one unfinished new recipe at most, and one unfinished edit for each recipe. */
export type DraftName = "new" | (string & {});

export function readDraft(name: DraftName): RecipeDraft | null {
  try {
    const stored = localStorage.getItem(PREFIX + name);
    return stored ? draftSchema.parse(JSON.parse(stored)) : null;
  } catch {
    // Storage is blocked, or an older version of the app wrote something else.
    return null;
  }
}

/** Returns false when the browser cannot store it, for example because storage is full. */
export function writeDraft(name: DraftName, draft: RecipeDraft): boolean {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function removeDraft(name: DraftName) {
  try {
    localStorage.removeItem(PREFIX + name);
  } catch {
    // Without storage there is no draft either.
  }
}

/** For a device that has lost its access. */
export function removeAllDrafts() {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    // Without storage there are no drafts either.
  }
}
