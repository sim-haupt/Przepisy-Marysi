import {
  type DishImageRecipe,
  normalizeName,
  type Photo,
  photoSchema,
  RECIPE_LIMITS,
  type RecipeDetails,
  type RecipeInput,
  UNREADABLE_MARK,
} from "@przepisy/shared";
import { z } from "zod";

/*
 * What the recipe form holds while the user types, and every change to it. Nothing here
 * touches the screen, the browser or the API.
 */

const lineSchema = z.object({ id: z.string(), text: z.string() });

const groupSchema = z.object({
  id: z.string(),
  /** Null for ingredients without a heading. */
  name: z.string().nullable(),
  ingredients: z.array(lineSchema),
});

export const recipeFormSchema = z.object({
  name: z.string(),
  groups: z.array(groupSchema).min(1),
  steps: z.array(lineSchema),
  /** One text. An empty line separates two tips. */
  tips: z.string(),
  personalNotes: z.string(),
  categoryIds: z.array(z.string()),
  tags: z.array(z.string()),
  /** Typed, but not added yet. It is saved too, because the user means it. */
  newTag: z.string(),
  dishPhoto: photoSchema.nullable().default(null),
  /** Photographs of the original recipe, in the order of its pages. */
  originalPhotos: z
    .array(
      z.object({
        /** The place in the list. It stays when another photograph takes this place. */
        id: z.string(),
        /** Null while the first photograph for this place is still on its way. */
        photo: photoSchema.nullable(),
      }),
    )
    .default([]),
});

/**
 * An ingredient or a step. The id of a saved line stays with it. The API replaces the id of
 * a new one.
 */
export type Line = z.infer<typeof lineSchema>;
export type IngredientGroup = z.infer<typeof groupSchema>;
export type RecipeForm = z.infer<typeof recipeFormSchema>;
export type OriginalPhoto = RecipeForm["originalPhotos"][number];

export const newLine = (text = ""): Line => ({ id: crypto.randomUUID(), text });

export const newGroup = (name: string | null): IngredientGroup => ({
  id: crypto.randomUUID(),
  name,
  ingredients: [newLine()],
});

export function emptyForm(): RecipeForm {
  return {
    name: "",
    groups: [newGroup(null)],
    steps: [newLine()],
    tips: "",
    personalNotes: "",
    categoryIds: [],
    tags: [],
    newTag: "",
    dishPhoto: null,
    originalPhotos: [],
  };
}

export function formFromRecipe(recipe: RecipeDetails): RecipeForm {
  return {
    name: recipe.name,
    groups: recipe.ingredientGroups,
    steps: recipe.steps,
    tips: recipe.tips.join("\n\n"),
    personalNotes: recipe.personalNotes ?? "",
    categoryIds: recipe.categoryIds,
    tags: recipe.tags,
    newTag: "",
    dishPhoto: recipe.dishPhoto,
    originalPhotos: recipe.originalPhotos.map((photo) => ({ id: photo.id, photo })),
  };
}

export const isFilled = ({ text }: Line) => text.trim() !== "";

/** What is sent to the API: without empty lines and without spaces around the texts. */
export function toRecipeInput(form: RecipeForm): RecipeInput {
  const filled = (lines: Line[]) =>
    lines.filter(isFilled).map(({ id, text }) => ({ id, text: text.trim() }));
  return {
    name: form.name.trim(),
    ingredientGroups: form.groups
      .map(({ id, name, ingredients }) => ({
        id,
        name: name?.trim() || null,
        ingredients: filled(ingredients),
      }))
      .filter((group) => group.name !== null || group.ingredients.length > 0),
    steps: filled(form.steps),
    tips: tipsOf(form),
    personalNotes: form.personalNotes.trim() || null,
    categoryIds: form.categoryIds,
    tags: withTag(form).tags,
    dishPhotoId: form.dishPhoto?.id ?? null,
    originalPhotoIds: form.originalPhotos.flatMap(({ photo }) => photo?.id ?? []),
  };
}

/** What a generated photograph is made from. Null while the name or the ingredients are missing. */
export function dishImageRecipe(form: RecipeForm): DishImageRecipe | null {
  const { name, ingredientGroups, steps, tips } = toRecipeInput(form);
  const texts = (lines: { text: string }[]) => lines.map(({ text }) => text);
  const groups = ingredientGroups
    .filter((group) => group.ingredients.length > 0)
    .map(({ name, ingredients }) => ({ name, ingredients: texts(ingredients) }));
  if (!name || groups.length === 0) return null;
  return { name, ingredientGroups: groups, steps: texts(steps), tips };
}

/** An empty line separates two tips. */
export const tipsOf = ({ tips }: Pick<RecipeForm, "tips">): string[] =>
  tips
    .split(/\n\s*\n/)
    .map((tip) => tip.trim())
    .filter(Boolean);

/** Two forms with the same fingerprint save the same recipe. */
export const fingerprint = (form: RecipeForm) => write(toRecipeInput(form));

/** Categories and tags have no order of their own. */
const write = (recipe: RecipeInput) =>
  JSON.stringify({
    ...recipe,
    categoryIds: recipe.categoryIds.toSorted(),
    tags: recipe.tags.toSorted(),
  });

/** True when two recipes say the same. The API gives new lines other ids when it saves them. */
export function isSameText(a: RecipeInput, b: RecipeInput): boolean {
  const words = (recipe: RecipeInput) =>
    JSON.stringify(JSON.parse(write(recipe)), (key, value: unknown) =>
      key === "id" ? undefined : value,
    );
  return words(a) === words(b);
}

export type RecipeLabels = Pick<RecipeInput, "categoryIds" | "tags">;

/** The fingerprint of the same recipe after a category or a tag was renamed or deleted. */
export function changeFingerprint(
  fingerprint: string,
  change: (labels: RecipeLabels) => RecipeLabels,
): string {
  const recipe = JSON.parse(fingerprint) as RecipeInput;
  return write({ ...recipe, ...change(recipe) });
}

// --- Lists of lines ---------------------------------------------------------

export type LineKind = "ingredient" | "step";

/* The app numbers the steps itself. */
const LIST_MARKS: Record<LineKind, RegExp> = {
  ingredient: /^\s*[-–—•*·▪]\s+/,
  step: /^\s*(?:[-–—•*·▪]|\d{1,2}[.)])\s+/,
};

/**
 * Applies what the user typed or pasted into one line. Several pasted lines become several
 * ingredients or steps. The Enter key starts a new ingredient, but in a step it is an
 * ordinary line break. Looking at the text and not at the paste event also covers the
 * clipboard of phone keyboards, which does not always send one.
 */
export function editLine(
  lines: Line[],
  id: string,
  text: string,
  kind: LineKind,
): { lines: Line[]; added: number; focusId?: string } {
  const index = lines.findIndex((line) => line.id === id);
  const line = lines[index];
  if (!line) return { lines, added: 0 };

  const texts =
    kind === "ingredient" ? splitIngredient(text) : splitStep(line.text, text);
  const kept = findKept(texts, line.text);
  const edited = texts.map((item, position) =>
    position === kept ? { ...line, text: item } : newLine(item),
  );
  const added = edited.length - 1;
  return {
    lines: lines.toSpliced(index, 1, ...edited),
    added,
    focusId: added > 0 ? edited.at(-1)!.id : undefined,
  };
}

/**
 * Which of the new texts stays the same line. Something written in front of a text only makes
 * room above it, and an uncertain place of an import must not lose its line by that.
 */
function findKept(texts: string[], old: string): number {
  const same = old.trim() ? texts.findIndex((text) => text.trim() === old.trim()) : -1;
  if (same >= 0) return same;
  const unreadable = old.includes(UNREADABLE_MARK)
    ? texts.findIndex((text) => text.includes(UNREADABLE_MARK))
    : -1;
  return Math.max(unreadable, 0);
}

const tidy = (texts: string[], kind: LineKind) =>
  texts.map((text) => text.replace(LIST_MARKS[kind], "").trim()).filter(Boolean);

function splitIngredient(text: string): string[] {
  if (!text.includes("\n")) return [text];
  const texts = tidy(text.split("\n"), "ingredient");
  // Enter in an empty line would only pile up empty lines.
  if (texts.length === 0) return [""];
  if (texts.length > 1) return texts;
  return /^\s*\n/.test(text) ? ["", texts[0]!] : [texts[0]!, ""];
}

function splitStep(old: string, next: string): string[] {
  const { before, inserted, after } = difference(old, next);
  // The Enter key adds a line break and nothing else.
  if (!inserted.includes("\n") || !inserted.trim()) return [next];
  const texts = inserted.split("\n");
  texts[0] = before + texts[0];
  texts[texts.length - 1] += after;
  const steps = tidy(texts, "step");
  return steps.length > 1 ? steps : [next];
}

/** Finds the one place where a text has changed. */
function difference(old: string, next: string) {
  const shorter = Math.min(old.length, next.length);
  let start = 0;
  while (start < shorter && old[start] === next[start]) start += 1;
  let end = 0;
  while (
    end < shorter - start &&
    old[old.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end += 1;
  }
  return {
    before: next.slice(0, start),
    inserted: next.slice(start, next.length - end),
    after: next.slice(next.length - end),
  };
}

export type Direction = "up" | "down";

/** Swaps a line with its neighbour. Returns the same list at its ends. */
export function moveLine<T extends { id: string }>(
  lines: T[],
  id: string,
  direction: Direction,
): T[] {
  const from = lines.findIndex((line) => line.id === id);
  const line = lines[from];
  const to = direction === "up" ? from - 1 : from + 1;
  if (!line || to < 0 || to >= lines.length) return lines;
  return lines.toSpliced(from, 1).toSpliced(to, 0, line);
}

/** Moves an ingredient, and at the end of its group into the next one. */
export function moveIngredient(
  groups: IngredientGroup[],
  id: string,
  direction: Direction,
): IngredientGroup[] {
  const from = groups.findIndex((group) => group.ingredients.some((i) => i.id === id));
  const group = groups[from];
  const line = group?.ingredients.find((ingredient) => ingredient.id === id);
  if (!group || !line) return groups;

  const moved = moveLine(group.ingredients, id, direction);
  if (moved !== group.ingredients) {
    return groups.with(from, { ...group, ingredients: moved });
  }
  const to = direction === "up" ? from - 1 : from + 1;
  const target = to < 0 ? undefined : groups[to];
  if (!target) return groups;
  return groups
    .with(from, {
      ...group,
      ingredients: group.ingredients.filter((ingredient) => ingredient !== line),
    })
    .with(to, {
      ...target,
      ingredients:
        direction === "up"
          ? [...target.ingredients, line]
          : [line, ...target.ingredients],
    });
}

/** Puts a removed ingredient back to its place, as far as that still exists. */
export function restoreIngredient(
  groups: IngredientGroup[],
  line: Line,
  place: { groupId: string; index: number },
): IngredientGroup[] {
  const found = groups.findIndex((group) => group.id === place.groupId);
  const at = Math.max(found, 0);
  return groups.with(at, {
    ...groups[at]!,
    ingredients: groups[at]!.ingredients.toSpliced(place.index, 0, line),
  });
}

/** Removes the heading of a group. Its ingredients join the group above and are not lost. */
export function removeGroup(groups: IngredientGroup[], id: string): IngredientGroup[] {
  const index = groups.findIndex((group) => group.id === id);
  const group = groups[index];
  if (!group) return groups;
  const above = groups[index - 1];
  if (!above) return groups.with(index, { ...group, name: null });
  return groups.toSpliced(index - 1, 2, {
    ...above,
    ingredients: [...above.ingredients, ...group.ingredients.filter(isFilled)],
  });
}

// --- Photographs of the original recipe --------------------------------------

/**
 * Puts a stored photograph into its place. The same photograph is not kept twice: the new
 * place then disappears, and a place that had another photograph keeps that one.
 */
export function placePhoto(
  photos: OriginalPhoto[],
  id: string,
  photo: Photo,
): OriginalPhoto[] {
  const isKnown = photos.some((item) => item.id !== id && item.photo?.id === photo.id);
  if (isKnown) return photos.filter((item) => item.id !== id || item.photo !== null);
  return photos.map((item) => (item.id === id ? { ...item, photo } : item));
}

/** Shows a photograph as it is stored now, for example after it was turned. */
export function updatePhotos(form: RecipeForm, stored: Photo[]): RecipeForm {
  const newest = (photo: Photo) => stored.find(({ id }) => id === photo.id) ?? photo;
  return {
    ...form,
    dishPhoto: form.dishPhoto && newest(form.dishPhoto),
    originalPhotos: form.originalPhotos.map(({ id, photo }) => ({
      id,
      photo: photo && newest(photo),
    })),
  };
}

/** The ids of all stored photographs of a form. */
export const photoIds = (form: RecipeForm): string[] =>
  [form.dishPhoto, ...form.originalPhotos.map((item) => item.photo)].flatMap(
    (photo) => photo?.id ?? [],
  );

/** Takes photographs out that no longer exist. */
export function withoutPhotos(form: RecipeForm, missing: Set<string>): RecipeForm {
  const exists = (photo: Photo | null) => !photo || !missing.has(photo.id);
  return {
    ...form,
    dishPhoto: exists(form.dishPhoto) ? form.dishPhoto : null,
    originalPhotos: form.originalPhotos.filter(({ photo }) => exists(photo)),
  };
}

// --- Tags -------------------------------------------------------------------

/** Moves the typed tag into the list. `known` provides the spelling of existing tags. */
export function withTag(form: RecipeForm, known: string[] = []): RecipeForm {
  const tag = form.newTag.trim().replace(/\s+/g, " ");
  if (!tag) return form;
  const isSame = (other: string) => normalizeName(other) === normalizeName(tag);
  const tags = form.tags.some(isSame)
    ? form.tags
    : [...form.tags, known.find(isSame) ?? tag];
  return { ...form, tags, newTag: "" };
}

/** Small letters without accents, because "swieta" should find "Święta". */
const plain = (text: string) =>
  normalizeName(text).normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ł", "l");

const MAX_SUGGESTIONS = 8;

/**
 * Existing tags that fit what is typed and are not chosen yet. Tags with a word that starts
 * like this come first. Without any text, the first tags of the alphabet.
 */
export function suggestTags({ newTag, tags }: RecipeForm, known: string[]): string[] {
  const chosen = new Set(tags.map(normalizeName));
  const typed = plain(newTag);
  const startsAWord = (tag: string) => ` ${plain(tag)}`.includes(` ${typed}`);
  const fitting = known.filter(
    (tag) => !chosen.has(normalizeName(tag)) && plain(tag).includes(typed),
  );
  return [
    ...fitting.filter(startsAWord),
    ...fitting.filter((tag) => !startsAWord(tag)),
  ].slice(0, MAX_SUGGESTIONS);
}

// --- Checks -----------------------------------------------------------------

export type FormErrors = {
  name?: string;
  tips?: string;
  personalNotes?: string;
  /** By the id of the group, ingredient or step. */
  lines: Record<string, string>;
};

/** Adds the fields that an incomplete recipe needs, so that `findErrors` can point to them. */
export function withRequiredFields(form: RecipeForm): RecipeForm {
  const [first, ...others] = form.groups;
  const hasIngredients = form.groups.some((group) => group.ingredients.length > 0);
  return {
    ...form,
    groups:
      first && !hasIngredients
        ? [{ ...first, ingredients: [newLine()] }, ...others]
        : form.groups,
    steps: form.steps.length > 0 ? form.steps : [newLine()],
  };
}

/**
 * Explains in Polish what has to change before the recipe can be saved. Expects the fields of
 * `withRequiredFields`.
 */
export function findErrors(form: RecipeForm): FormErrors | null {
  const errors: FormErrors = { lines: {} };
  if (!form.name.trim()) errors.name = "Wpisz nazwę przepisu.";
  else if (form.name.trim().length > RECIPE_LIMITS.name) {
    errors.name = "Ta nazwa jest za długa. Skróć ją.";
  }

  const ingredients = form.groups.flatMap((group) => group.ingredients);
  if (!ingredients.some(isFilled) && ingredients[0]) {
    errors.lines[ingredients[0].id] = "Wpisz co najmniej jeden składnik.";
  }
  if (!form.steps.some(isFilled) && form.steps[0]) {
    errors.lines[form.steps[0].id] = "Opisz co najmniej jeden krok.";
  }

  for (const { id, name } of form.groups) {
    if ((name ?? "").trim().length > RECIPE_LIMITS.groupName) {
      errors.lines[id] = "Ta nazwa jest za długa. Skróć ją.";
    }
  }
  for (const { id, text } of ingredients) {
    if (text.trim().length > RECIPE_LIMITS.ingredient) {
      errors.lines[id] = "Ten tekst jest za długi. Podziel go na kilka składników.";
    }
  }
  for (const { id, text } of form.steps) {
    if (text.trim().length > RECIPE_LIMITS.step) {
      errors.lines[id] = "Ten tekst jest za długi. Podziel go na kilka kroków.";
    }
  }
  if (toRecipeInput(form).tips.some((tip) => tip.length > RECIPE_LIMITS.tip)) {
    errors.tips = "Ten tekst jest za długi. Podziel go pustym wierszem.";
  }
  if (form.personalNotes.trim().length > RECIPE_LIMITS.personalNotes) {
    errors.personalNotes = "Ten tekst jest za długi. Skróć go.";
  }

  const { lines, ...others } = errors;
  const isFine = Object.keys(lines).length === 0 && Object.keys(others).length === 0;
  return isFine ? null : errors;
}
