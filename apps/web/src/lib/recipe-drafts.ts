import { z } from "zod";
import { changeFingerprint, type RecipeLabels, recipeFormSchema } from "./recipe-form";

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
    if (!stored) return null;
    const { form, ...draft } = draftSchema.parse(JSON.parse(stored));
    // The files of photographs that were still on their way are gone.
    const originalPhotos = form.originalPhotos.filter(({ photo }) => photo !== null);
    return { ...draft, form: { ...form, originalPhotos } };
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

function draftNames(): DraftName[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .map((key) => key.slice(PREFIX.length));
  } catch {
    // Without storage there are no drafts either.
    return [];
  }
}

/** For a device that has lost its access. */
export function removeAllDrafts() {
  draftNames().forEach(removeDraft);
}

/**
 * Applies a renamed or deleted category or tag to all unfinished recipes. Saving one would
 * otherwise bring a deleted tag back, or ask about a change that the user made here.
 */
export function changeLabelsInDrafts(change: (labels: RecipeLabels) => RecipeLabels) {
  for (const name of draftNames()) {
    const draft = readDraft(name);
    if (!draft) continue;
    const { form, base } = draft;
    writeDraft(name, {
      ...draft,
      form: { ...form, ...change(form) },
      base: base && { ...base, fingerprint: changeFingerprint(base.fingerprint, change) },
    });
  }
}
