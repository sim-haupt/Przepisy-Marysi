import { randomUUID } from "node:crypto";
import {
  type DraftProblem,
  type ImportDraftContent,
  importDraftContentSchema,
  toErrorIssues,
  type Uncertainty,
  UNREADABLE_MARK,
} from "@przepisy/shared";
import { z } from "zod";
import { RecognitionError } from "./errors";
import { numbersIn } from "./numbers";

const lineSchema = z.strictObject({ text: z.string() });

/** What the AI has to return. OpenAI enforces its shape, and `readExtraction` its meaning. */
export const extractionSchema = z.strictObject({
  recipes: z.array(
    z.strictObject({
      name: z.string().nullable(),
      ingredientGroups: z.array(
        z.strictObject({
          name: z.string().nullable(),
          ingredients: z.array(lineSchema),
        }),
      ),
      steps: z.array(lineSchema),
      tips: z.array(z.string()),
      sourceImageIndexes: z.array(z.number().int()),
      uncertainties: z.array(
        z.strictObject({
          fieldPath: z.string(),
          originalFragment: z.string(),
          suggestedReading: z.string().nullable(),
          reason: z.string(),
          sourceImageIndex: z.number().int().nullable(),
        }),
      ),
    }),
  ),
  warnings: z.array(z.string()),
});

export type Extraction = z.infer<typeof extractionSchema>;
export type ExtractedRecipe = Extraction["recipes"][number];

/** What the AI has read: a number of photographs, or a text. */
export type Source = { photoCount: number } | { text: string };

export type FoundRecipe = {
  content: ImportDraftContent;
  /** Positions of the photographs that show the recipe. */
  photoIndexes: number[];
  /** For each uncertainty, the position of the photograph that shows it, if it is known. */
  doubtPhotoIndexes: (number | null)[];
};

/** Turns the raw answer of the AI into recipes for the review, or refuses it. */
export function readExtraction(
  answer: string,
  source: Source,
): { recipes: FoundRecipe[]; warnings: string[] } {
  const extraction = parse(answer);
  return {
    recipes: extraction.recipes.flatMap((recipe) => readRecipe(recipe, source) ?? []),
    warnings: extraction.warnings.map((warning) => warning.trim()).filter(Boolean),
  };
}

function parse(answer: string): Extraction {
  let json: unknown;
  try {
    json = JSON.parse(answer);
  } catch {
    // The error of JSON.parse quotes the recipe, which does not belong into a log.
    throw new RecognitionError("RESULT_INVALID", "The answer is not valid JSON");
  }
  return check(extractionSchema, json);
}

function check<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const places = toErrorIssues(result.error).map(
    ({ path, message }) => `${path}: ${message}`,
  );
  throw new RecognitionError(
    "RESULT_INVALID",
    `The answer does not match the schema. ${places.slice(0, 5).join("; ")}`,
  );
}

/** A place in the recipe, by the path that the AI uses for it. */
type Place = Pick<Uncertainty, "part" | "lineId"> & { text: string };

const RECIPE = { part: "recipe", lineId: null } as const;

function readRecipe(recipe: ExtractedRecipe, source: Source): FoundRecipe | null {
  const places = new Map<string, Place>();
  /** Gives a line its lasting id. Blank lines disappear, without moving the paths of others. */
  const line = (path: string, part: Place["part"], value: string) => {
    const text = value.trim();
    if (!text) return [];
    const id = randomUUID();
    places.set(path, { part, lineId: id, text });
    return [{ id, text }];
  };

  const name = recipe.name?.trim() || null;
  places.set("name", { part: "name", lineId: null, text: name ?? "" });

  const ingredientGroups = recipe.ingredientGroups.flatMap((group, index) => {
    const path = `ingredientGroups.${index}`;
    const id = randomUUID();
    const groupName = group.name?.trim() || null;
    const ingredients = group.ingredients.flatMap(({ text }, position) =>
      line(`${path}.ingredients.${position}`, "ingredient", text),
    );
    if (!groupName && ingredients.length === 0) return [];
    places.set(path, { part: "group", lineId: id, text: groupName ?? "" });
    return [{ id, name: groupName, ingredients }];
  });
  const steps = recipe.steps.flatMap(({ text }, index) =>
    line(`steps.${index}`, "step", text),
  );
  const tips = recipe.tips.flatMap((text, index) => line(`tips.${index}`, "tip", text));

  const uncertainties: Uncertainty[] = recipe.uncertainties.map(
    ({ fieldPath, ...rest }) => {
      // A path that leads nowhere must not hide the doubt itself.
      const { part, lineId } = places.get(plainPath(fieldPath)) ?? RECIPE;
      return {
        id: randomUUID(),
        part,
        lineId,
        photoId: null,
        originalFragment: rest.originalFragment.trim(),
        suggestedReading: rest.suggestedReading?.trim() || null,
        reason: rest.reason.trim(),
      };
    },
  );
  uncertainties.push(...findUnreported([...places.values()], uncertainties, source));

  const isEmpty = !name && ingredientGroups.length + steps.length + tips.length === 0;
  if (isEmpty && uncertainties.length === 0) return null;

  const problems: DraftProblem[] = [];
  if (!name) problems.push("NAME_MISSING");
  if (!ingredientGroups.some((group) => group.ingredients.length > 0)) {
    problems.push("INGREDIENTS_MISSING");
  }
  if (steps.length === 0) problems.push("STEPS_MISSING");
  const photos = readPhotoIndexes(recipe.sourceImageIndexes, source);
  if (!photos.areClear) problems.push("PHOTOS_UNCLEAR");

  return {
    content: check(importDraftContentSchema, {
      name,
      ingredientGroups,
      steps,
      tips,
      uncertainties,
      problems,
    }),
    photoIndexes: photos.indexes,
    doubtPhotoIndexes: uncertainties.map((_, index) => {
      const photo = recipe.uncertainties[index]?.sourceImageIndex ?? null;
      return photo !== null && photos.indexes.includes(photo) ? photo : null;
    }),
  };
}

/** "recipes[0].steps[1].text", "/steps/1/text" and "steps.1" are the same place. */
function plainPath(path: string): string {
  return path
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .join(".")
    .replace(/^recipes\.\d+\./, "")
    .replace(/\.(text|name)$/, "");
}

/** Doubts that can be found without the AI. */
function findUnreported(
  places: Place[],
  reported: Uncertainty[],
  source: Source,
): Uncertainty[] {
  const known = "text" in source ? new Set(numbersIn(source.text)) : null;
  return places.flatMap(({ part, lineId, text }) => {
    if (reported.some((other) => other.part === part && other.lineId === lineId)) {
      return [];
    }
    const doubt = (reason: string) => [
      {
        id: randomUUID(),
        part,
        lineId,
        photoId: null,
        originalFragment: text,
        suggestedReading: null,
        reason,
      },
    ];
    if (text.includes(UNREADABLE_MARK)) {
      return doubt("Tego fragmentu nie udało się odczytać.");
    }
    const added = known && numbersIn(text).find((number) => !known.has(number));
    return added ? doubt("Tej liczby nie ma we wklejonym tekście.") : [];
  });
}

function readPhotoIndexes(indexes: number[], source: Source) {
  const count = "photoCount" in source ? source.photoCount : 0;
  const all = Array.from({ length: count }, (_, index) => index);
  const areValid =
    indexes.every((index) => all.includes(index)) &&
    new Set(indexes).size === indexes.length &&
    (indexes.length > 0 || count === 0);
  if (areValid) return { indexes: indexes.toSorted((a, b) => a - b), areClear: true };
  // With one photograph there is no doubt which one it is.
  return { indexes: all, areClear: count <= 1 };
}
