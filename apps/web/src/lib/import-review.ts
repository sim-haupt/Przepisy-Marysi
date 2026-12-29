import {
  capitalizeName,
  type DraftProblem,
  type ImportDraftContent,
  type Photo,
  type RecipeInput,
  type Recognition,
  type RecognitionDraft,
  type Uncertainty,
  UNREADABLE_MARK,
} from "@przepisy/shared";
import type { RecipeDraft } from "./recipe-drafts";
import {
  emptyForm,
  fingerprint,
  isFilled,
  type Line,
  newLine,
  type RecipeForm,
  tipsOf,
  toRecipeInput,
} from "./recipe-form";

/*
 * The review of what the AI has read: which uncertain places are still open, and how recipes are
 * merged and split. Nothing here touches the screen, the browser or the API.
 */

// --- From an import to the form ----------------------------------------------

/** The photographs of a draft, as they are now. */
export function photosOf(recognition: Recognition, ids: string[]): Photo[] {
  return ids.flatMap((id) => recognition.photos.find((photo) => photo.id === id) ?? []);
}

const asOriginals = (photos: Photo[]) => photos.map((photo) => ({ id: photo.id, photo }));

function formFromContent(content: ImportDraftContent, photos: Photo[]): RecipeForm {
  const empty = emptyForm();
  const { name, ingredientGroups, steps, tips } = content;
  return {
    ...empty,
    name: name ?? "",
    groups: ingredientGroups.length > 0 ? ingredientGroups : empty.groups,
    steps: steps.length > 0 ? steps : empty.steps,
    tips: tips.map(({ text }) => text).join("\n\n"),
    originalPhotos: asOriginals(photos),
  };
}

function formFromReview(
  recipe: RecipeInput,
  photos: Photo[],
  dishPhoto: Photo | null,
): RecipeForm {
  const withId = <T extends { id?: string }>(line: T) => ({
    ...line,
    id: line.id ?? crypto.randomUUID(),
  });
  return {
    name: recipe.name,
    groups: recipe.ingredientGroups.map((group) => ({
      ...withId(group),
      ingredients: group.ingredients.map(withId),
    })),
    steps: recipe.steps.map(withId),
    tips: recipe.tips.join("\n\n"),
    personalNotes: recipe.personalNotes ?? "",
    categoryIds: recipe.categoryIds,
    tags: recipe.tags,
    newTag: "",
    dishPhoto,
    originalPhotos: asOriginals(photos),
  };
}

/** What the form starts with when nothing was changed on this device. */
export function startOfReview(
  recognition: Recognition,
  { id, review, content, photoIds }: RecognitionDraft,
  dishPhoto: Photo | null = null,
): RecipeDraft {
  const photos = photosOf(recognition, photoIds);
  return {
    recipeId: id,
    base: null,
    form: review
      ? formFromReview(review, photos, dishPhoto)
      : formFromContent(content, photos),
    confirmed: review ? content.uncertainties.map((doubt) => doubt.id) : [],
  };
}

/** Two reviews with the same mark hold the same recipe and the same confirmations. */
export const reviewMark = ({ form, confirmed = [] }: RecipeDraft) =>
  JSON.stringify([fingerprint(form), confirmed.toSorted()]);

// --- Uncertain places --------------------------------------------------------

export type DoubtState = "open" | "confirmed" | "corrected" | "removed";
export type Doubt = Uncertainty & { state: DoubtState };

/** The text of a place. Undefined when the place does not exist, or is the whole recipe. */
function readText(content: ImportDraftContent, { part, lineId }: Uncertainty) {
  const byId = (lines: Line[]) => lines.find(({ id }) => id === lineId)?.text;
  switch (part) {
    case "name":
      return content.name ?? "";
    case "group": {
      const group = content.ingredientGroups.find(({ id }) => id === lineId);
      return group && (group.name ?? "");
    }
    case "ingredient":
      return byId(content.ingredientGroups.flatMap((group) => group.ingredients));
    case "step":
      return byId(content.steps);
    case "tip":
      return byId(content.tips);
    case "recipe":
      return undefined;
  }
}

function formText(form: RecipeForm, { part, lineId }: Uncertainty) {
  const byId = (lines: Line[]) => lines.find(({ id }) => id === lineId)?.text;
  if (part === "name") return form.name;
  if (part === "step") return byId(form.steps);
  if (part === "ingredient") return byId(form.groups.flatMap((g) => g.ingredients));
  const group = form.groups.find(({ id }) => id === lineId);
  return group && (group.name ?? "");
}

function stateOf(
  doubt: Uncertainty,
  content: ImportDraftContent,
  form: RecipeForm,
  confirmed: string[],
): DoubtState {
  if (confirmed.includes(doubt.id)) return "confirmed";
  if (doubt.part === "recipe") return "open";
  const before = readText(content, doubt) ?? "";
  if (doubt.part === "tip") {
    // All tips are one text, so the line is found by its words.
    const isThere = form.tips.includes(before) || form.tips.includes(UNREADABLE_MARK);
    return isThere ? "open" : "corrected";
  }
  const now = formText(form, doubt);
  if (now === undefined) return "removed";
  // The app itself writes the capital letter of a name, so that corrects nothing.
  const words = (text: string) =>
    doubt.part === "name" ? capitalizeName(text.trim()) : text.trim();
  const isCorrected = words(now) !== words(before) && !now.includes(UNREADABLE_MARK);
  return isCorrected ? "corrected" : "open";
}

/**
 * The uncertain places of a recipe. A place is settled when the user confirms it, removes it, or
 * changes its text so that nothing unreadable is left. Undoing the change opens it again.
 */
export function readDoubts(
  content: ImportDraftContent,
  { form, confirmed = [] }: Pick<RecipeDraft, "form" | "confirmed">,
): Doubt[] {
  return content.uncertainties.map((doubt) => ({
    ...doubt,
    state: stateOf(doubt, content, form, confirmed),
  }));
}

export const isOpen = ({ state }: Doubt) => state === "open";

export const settledIds = (doubts: Doubt[]) =>
  doubts.filter((doubt) => !isOpen(doubt)).map(({ id }) => id);

/** A recipe without steps is complete, so older drafts that miss them say nothing. */
export type MissingPart = Exclude<DraftProblem, "STEPS_MISSING">;

/** What is missing in the form and was not found by the AI either. */
export function missingParts(
  content: ImportDraftContent,
  form: RecipeForm,
): MissingPart[] {
  const isMissing: Record<MissingPart, boolean> = {
    NAME_MISSING: !form.name.trim(),
    INGREDIENTS_MISSING: !form.groups.some((group) => group.ingredients.some(isFilled)),
    PHOTOS_UNCLEAR: true,
  };
  return content.problems.filter(
    (problem) => problem !== "STEPS_MISSING" && isMissing[problem],
  ) as MissingPart[];
}

// --- Merging and splitting ---------------------------------------------------

/** A recipe in the review, with its places that are still uncertain. */
export type ReviewedPart = {
  form: RecipeForm;
  open: Uncertainty[];
  arePhotosUnclear: boolean;
};

/** One recipe out of several that belong together, in their order. The first name stays. */
export function mergeRecipes(parts: ReviewedPart[]): ReviewedPart {
  const [first, ...others] = parts;
  if (!first) throw new Error("There is nothing to merge");
  return others.reduce(mergeTwo, first);
}

function mergeTwo(a: ReviewedPart, b: ReviewedPart): ReviewedPart {
  const lines = (form: RecipeForm) =>
    form.groups
      .map((group) => ({ ...group, ingredients: group.ingredients.filter(isFilled) }))
      .filter((group) => group.name?.trim() || group.ingredients.length > 0);
  const name = b.form.name.trim();
  const isNameLost =
    name !== "" && a.form.name.trim() !== "" && name !== a.form.name.trim();

  // The title of a wrongly separated part is usually the heading of its ingredients.
  const groups = lines(b.form);
  const unnamed = isNameLost ? groups.find((group) => !group.name?.trim()) : undefined;
  const headed = groups.map((group) => (group === unnamed ? { ...group, name } : group));
  const notes = [
    a.form.personalNotes.trim(),
    isNameLost && !unnamed ? `Drugi tytuł: ${name}` : "",
    b.form.personalNotes.trim(),
  ].filter(Boolean);
  const known = new Set(a.form.originalPhotos.map(({ photo }) => photo?.id));

  const steps = [...a.form.steps, ...b.form.steps].filter(isFilled);
  const allGroups = [...lines(a.form), ...headed];
  return {
    form: {
      name: a.form.name.trim() ? a.form.name : b.form.name,
      groups: allGroups.length > 0 ? allGroups : a.form.groups,
      steps: steps.length > 0 ? steps : [newLine()],
      tips: [...tipsOf(a.form), ...tipsOf(b.form)].join("\n\n"),
      personalNotes: notes.join("\n\n"),
      categoryIds: [...new Set([...a.form.categoryIds, ...b.form.categoryIds])],
      tags: [...new Set([...a.form.tags, ...b.form.tags])],
      newTag: a.form.newTag || b.form.newTag,
      dishPhoto: a.form.dishPhoto ?? b.form.dishPhoto,
      originalPhotos: [
        ...a.form.originalPhotos,
        ...b.form.originalPhotos.filter(({ photo }) => !known.has(photo?.id)),
      ],
    },
    open: [
      ...a.open,
      ...b.open.map((doubt): Uncertainty => {
        if (doubt.part !== "name" || !isNameLost) return doubt;
        return unnamed
          ? { ...doubt, part: "group", lineId: unnamed.id }
          : { ...doubt, part: "recipe", lineId: null };
      }),
    ],
    arePhotosUnclear: a.arePhotosUnclear || b.arePhotosUnclear,
  };
}

/** Names a tip in a choice, because tips have no ids in the form. */
export const tipKey = (index: number) => `tip-${index}`;

/**
 * Two recipes out of one. `chosen` holds the ids of the ingredients and steps, and the keys of
 * the tips, that go to the second one. Both keep all photographs, because nobody knows better.
 */
export function splitRecipe(
  { form, open, arePhotosUnclear }: ReviewedPart,
  chosen: ReadonlySet<string>,
  secondName: string,
): [ReviewedPart, ReviewedPart] {
  const groups = form.groups.map((group) => {
    const filled = group.ingredients.filter(isFilled);
    const [moved, stays] = [true, false].map((isMoved) =>
      filled.filter(({ id }) => chosen.has(id) === isMoved),
    ) as [Line[], Line[]];
    return { group, moved, stays };
  });
  const orEmpty = <T>(items: T[], empty: () => T[]) =>
    items.length > 0 ? items : empty();
  const tips = tipsOf(form);

  const second: RecipeForm = {
    ...emptyForm(),
    name: secondName.trim(),
    groups: orEmpty(
      groups
        .filter(({ moved }) => moved.length > 0)
        .map(({ group, moved, stays }) => ({
          // A group in both recipes keeps its id in the first one.
          id: stays.length > 0 ? crypto.randomUUID() : group.id,
          name: group.name,
          ingredients: moved,
        })),
      () => emptyForm().groups,
    ),
    steps: orEmpty(
      form.steps.filter((step) => isFilled(step) && chosen.has(step.id)),
      () => [newLine()],
    ),
    tips: tips.filter((_, index) => chosen.has(tipKey(index))).join("\n\n"),
    originalPhotos: form.originalPhotos,
  };
  const first: RecipeForm = {
    ...form,
    groups: orEmpty(
      groups
        .filter(({ moved, stays }) => stays.length > 0 || moved.length === 0)
        .map(({ group, stays }) => ({ ...group, ingredients: stays })),
      () => emptyForm().groups,
    ),
    steps: orEmpty(
      form.steps.filter((step) => isFilled(step) && !chosen.has(step.id)),
      () => [newLine()],
    ),
    tips: tips.filter((_, index) => !chosen.has(tipKey(index))).join("\n\n"),
  };

  const goesToSecond = (doubt: Uncertainty) =>
    (doubt.part === "ingredient" || doubt.part === "step" || doubt.part === "group") &&
    formText(second, doubt) !== undefined;
  // About the whole recipe, or a tip that could be in either: both have to be checked.
  const isForBoth = ({ part }: Uncertainty) => part === "recipe" || part === "tip";
  return [
    {
      form: first,
      open: open.filter((doubt) => isForBoth(doubt) || !goesToSecond(doubt)),
      arePhotosUnclear,
    },
    {
      form: second,
      open: open.filter((doubt) => isForBoth(doubt) || goesToSecond(doubt)),
      arePhotosUnclear,
    },
  ];
}

export type NewDraft = { id: string; photoIds: string[]; content: ImportDraftContent };

/** What the API stores of a merged or split recipe. The rest stays in the form. */
export function toNewDraft(
  { form, open, arePhotosUnclear }: ReviewedPart,
  previous: ImportDraftContent[],
): NewDraft {
  const recipe = toRecipeInput(form);
  const line = ({ id, text }: { id?: string; text: string }) => ({ id: id!, text });
  const oldTips = previous.flatMap((content) => content.tips);
  const problems: DraftProblem[] = [];
  if (!recipe.name) problems.push("NAME_MISSING");
  if (!recipe.ingredientGroups.some((group) => group.ingredients.length > 0)) {
    problems.push("INGREDIENTS_MISSING");
  }
  if (arePhotosUnclear) problems.push("PHOTOS_UNCLEAR");

  const content: ImportDraftContent = {
    name: recipe.name || null,
    ingredientGroups: recipe.ingredientGroups.map(({ id, name, ingredients }) => ({
      id: id!,
      name,
      ingredients: ingredients.map(line),
    })),
    steps: recipe.steps.map(line),
    tips: recipe.tips.map((text) => ({
      id: oldTips.find((tip) => tip.text === text)?.id ?? crypto.randomUUID(),
      text,
    })),
    uncertainties: [],
    problems,
  };
  content.uncertainties = open.map((doubt) =>
    // A place that cannot be found any more must not hide the doubt itself.
    readText(content, doubt) === undefined
      ? { ...doubt, part: "recipe", lineId: null }
      : doubt,
  );
  return { id: crypto.randomUUID(), photoIds: recipe.originalPhotoIds, content };
}

/** A recipe that the user types next to the photographs or the text that could not be read. */
export const emptyNewDraft = ({ photoIds }: Recognition): NewDraft => ({
  id: crypto.randomUUID(),
  photoIds,
  content: {
    name: null,
    ingredientGroups: [],
    steps: [],
    tips: [],
    uncertainties: [],
    problems: [],
  },
});

/** Whether the user writes this recipe, because the AI has found nothing. */
export const isTyped = ({ content }: RecognitionDraft): boolean =>
  !content.name &&
  content.ingredientGroups.length === 0 &&
  content.steps.length === 0 &&
  content.tips.length === 0 &&
  content.problems.length === 0;

/** The name of a found recipe for a list or a message. */
export const draftName = ({ review, content }: RecognitionDraft): string =>
  capitalizeName(review?.name || content.name || "Przepis bez nazwy");
