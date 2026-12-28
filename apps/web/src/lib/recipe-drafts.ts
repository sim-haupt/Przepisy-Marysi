import { useMemo, useSyncExternalStore } from "react";
import { z } from "zod";
import { changeFingerprint, type RecipeLabels, recipeFormSchema } from "./recipe-form";

/*
 * Unfinished forms and recipes that wait for a connection, kept in this browser until the API has
 * them. localStorage and not IndexedDB, because it writes at once: also when the page closes in
 * the same moment.
 */

/**
 * Raise it when an older draft cannot be read any more, and add a step to `upgrade`. A draft exists
 * nowhere else, so it is never simply dropped.
 */
const VERSION = 1;

/** Brings what an older version of the app has written into the present shape. */
function upgrade(stored: unknown): unknown {
  const draft = z.looseObject({ version: z.int().default(1) }).parse(stored);
  // From a newer version of the app. It stays stored until that version is back.
  if (draft.version > VERSION) throw new Error("This draft is from a newer version");
  return draft;
}

/** Why a waiting recipe cannot be saved without the user. */
const waitingProblemSchema = z.enum([
  /** The cookbook has a similar one. */
  "similar",
  /** Someone has changed the recipe since. */
  "changed",
  /** Someone has deleted the recipe since. */
  "deleted",
  /** The API does not accept it. */
  "refused",
]);

export type WaitingProblem = z.infer<typeof waitingProblemSchema>;

const draftSchema = z.object({
  form: recipeFormSchema,
  /** The id that the new recipe will get, or the id of the recipe being edited. */
  recipeId: z.uuid(),
  /** Version and fingerprint of the recipe when its form opened. Null for a new recipe. */
  base: z.object({ version: z.int().positive(), fingerprint: z.string() }).nullable(),
  /** For an import: the uncertain places that the user has confirmed. */
  confirmed: z.array(z.string()).optional(),
  /** The user has saved it without a connection. It is sent as soon as there is one. */
  waiting: z
    .object({ problem: waitingProblemSchema.nullable(), allowSimilar: z.boolean() })
    .optional(),
});

export type RecipeDraft = z.infer<typeof draftSchema>;

const PREFIX = "recipe-draft:";

/**
 * There is one unfinished new recipe at most, any number of new ones that wait for a connection, one
 * edit for each recipe, one review for each recipe of an import, and one collection of photographs
 * that were not sent yet.
 */
export type DraftName = "new" | "photos" | (string & {});

const WAITING_NEW = "new:";
/** The place of a recipe that waits for a connection. "new" is then free for another one. */
export const waitingDraftName = ({
  base,
  recipeId,
}: Pick<RecipeDraft, "base" | "recipeId">): DraftName =>
  base ? recipeId : WAITING_NEW + recipeId;

export const reviewDraftName = (draftId: string): DraftName => `import:${draftId}`;

export function readDraft(name: DraftName): RecipeDraft | null {
  try {
    const stored = localStorage.getItem(PREFIX + name);
    if (!stored) return null;
    const { form, ...draft } = draftSchema.parse(upgrade(JSON.parse(stored)));
    // The files of photographs that were still on their way are gone.
    const originalPhotos = form.originalPhotos.filter(({ photo }) => photo !== null);
    return { ...draft, form: { ...form, originalPhotos } };
  } catch {
    // Storage is blocked, or an older version of the app wrote something else.
    return null;
  }
}

/** Drafts whose newest text exists only on the screen, because the browser did not store it. */
const unstored = new Set<DraftName>();

/** Returns false when the browser cannot store it, for example because storage is full. */
export function writeDraft(name: DraftName, draft: RecipeDraft): boolean {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify({ version: VERSION, ...draft }));
    unstored.delete(name);
    announce();
    return true;
  } catch {
    if (!unstored.has(name)) {
      unstored.add(name);
      announce();
    }
    return false;
  }
}

export function removeDraft(name: DraftName) {
  unstored.delete(name);
  try {
    localStorage.removeItem(PREFIX + name);
    announce();
  } catch {
    // Without storage there is no draft either.
  }
}

const PASTED_TEXT = `${PREFIX}pasted-text`;

/** The pasted text that was not sent yet. Not a form, but kept and forgotten like one. */
export function readPastedText(): string {
  try {
    return localStorage.getItem(PASTED_TEXT) ?? "";
  } catch {
    return "";
  }
}

/** Returns false when the browser cannot store it. */
export function writePastedText(text: string): boolean {
  try {
    if (text) localStorage.setItem(PASTED_TEXT, text);
    else localStorage.removeItem(PASTED_TEXT);
    return true;
  } catch {
    return false;
  }
}

/** For an import that is over. */
export const removeReviewDrafts = (draftIds: string[]) =>
  draftIds.forEach((id) => removeDraft(reviewDraftName(id)));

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

export type NamedDraft = { name: DraftName; draft: RecipeDraft };

/** New recipes that were saved without a connection, and edits that wait for one. */
export function readKeptRecipes(): NamedDraft[] {
  return draftNames()
    .toSorted()
    .flatMap((name) => {
      if (name === "new" || name === "photos" || name === "pasted-text") return [];
      const draft = readDraft(name);
      return draft && (draft.waiting || name.startsWith(WAITING_NEW))
        ? [{ name, draft }]
        : [];
    });
}

// --- Following changes ------------------------------------------------------

const listeners = new Set<() => void>();
/** Grows with every change, so that a component can tell whether to read again. */
let changes = 0;

function announce() {
  changes++;
  listeners.forEach((listener) => listener());
}

function subscribeToDrafts(listener: () => void) {
  const handleStorage = (event: StorageEvent) => {
    // Another tab has written it. Null means that everything was emptied.
    if (event.key === null || event.key.startsWith(PREFIX)) announce();
  };
  // One for all listeners would do, but there are only a few.
  window.addEventListener("storage", handleStorage);
  listeners.add(listener);
  return () => {
    window.removeEventListener("storage", handleStorage);
    listeners.delete(listener);
  };
}

export const draftChanges = () => changes;

/** Reads again after every change of a draft, also in another tab. */
export function useDrafts<T>(read: () => T, key = ""): T {
  const changes = useSyncExternalStore(subscribeToDrafts, draftChanges, () => 0);
  // `key` names what `read` depends on.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => read(), [changes, key]);
}

/** Whether the user has to be told that leaving the page loses the newest text of a form. */
export const useIsUnstored = (name: DraftName): boolean =>
  useSyncExternalStore(
    subscribeToDrafts,
    () => unstored.has(name),
    () => false,
  );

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
