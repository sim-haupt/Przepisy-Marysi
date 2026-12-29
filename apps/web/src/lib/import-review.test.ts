import {
  type ImportDraftContent,
  importDraftContentSchema,
  type Photo,
  type Recognition,
  type Uncertainty,
} from "@przepisy/shared";
import { describe, expect, it } from "vitest";
import {
  mergeRecipes,
  missingParts,
  readDoubts,
  type ReviewedPart,
  reviewMark,
  settledIds,
  splitRecipe,
  startOfReview,
  tipKey,
  toNewDraft,
} from "./import-review";
import { editLine, moveIngredient, type RecipeForm, toRecipeInput } from "./recipe-form";

const id = (number: number) =>
  `0198f1f4-0000-7000-8000-${String(number).padStart(12, "0")}`;
const [GROUP, FLOUR, SALT, STEP, TIP] = [id(1), id(2), id(3), id(4), id(5)];
const CREAM = id(6);
const MILK = id(7);

const doubt = (
  number: number,
  part: Uncertainty["part"],
  lineId: string | null,
): Uncertainty => ({
  id: id(100 + number),
  part,
  lineId,
  photoId: id(50),
  originalFragment: "",
  suggestedReading: null,
  reason: "Nieczytelne.",
});

const content: ImportDraftContent = {
  name: "Sernik",
  ingredientGroups: [
    {
      id: GROUP,
      name: null,
      ingredients: [
        { id: FLOUR, text: "[?] g mąki" },
        { id: SALT, text: "sól" },
      ],
    },
    { id: CREAM, name: "Krem", ingredients: [{ id: MILK, text: "mleko" }] },
  ],
  steps: [{ id: STEP, text: "Piec 40 minut." }],
  tips: [{ id: TIP, text: "Dobrze schłodzić." }],
  uncertainties: [
    doubt(1, "name", null),
    doubt(2, "ingredient", FLOUR),
    doubt(3, "step", STEP),
    doubt(4, "tip", TIP),
    doubt(5, "group", CREAM),
    doubt(6, "recipe", null),
  ],
  problems: [],
};

const photo = (number: number): Photo => ({
  id: id(number),
  role: "ORIGINAL",
  rotation: 0,
  originalUrl: `/photos/${number}/original`,
  images: [{ url: `/photos/${number}`, width: 10, height: 10 }],
});

const recognition: Recognition = {
  id: id(9),
  createdAt: "2026-12-28T12:00:00.000Z",
  status: "SUCCEEDED",
  errorCode: null,
  photoIds: [id(50), id(51)],
  photos: [photo(50), photo(51)],
  text: null,
  warnings: [],
  drafts: [
    {
      id: id(10),
      status: "PENDING_REVIEW",
      photoIds: [id(50)],
      content,
      review: null,
      recipeId: null,
    },
  ],
};
const start = startOfReview(recognition, recognition.drafts[0]!);
const states = (form: RecipeForm, confirmed: string[] = []) =>
  readDoubts(content, { form, confirmed }).map(({ state }) => state);

const setFlour = (form: RecipeForm, text: string): RecipeForm => ({
  ...form,
  groups: form.groups.map((group) => ({
    ...group,
    ingredients: group.ingredients.map((line) =>
      line.id === FLOUR ? { ...line, text } : line,
    ),
  })),
});

describe("the start of a review", () => {
  it("holds what was read, with its photographs and without categories or tags", () => {
    expect(start.form).toMatchObject({
      name: "Sernik",
      categoryIds: [],
      tags: [],
      originalPhotos: [{ id: id(50) }],
    });
    // Nothing unclear was filled in.
    expect(start.form.groups[0]!.ingredients[0]!.text).toBe("[?] g mąki");
  });

  it("comes back from a stored review with every place settled", () => {
    const review = {
      ...toRecipeInput(setFlour(start.form, "300 g mąki")),
      tags: ["Święta"],
    };
    const again = startOfReview(recognition, { ...recognition.drafts[0]!, review });
    expect(toRecipeInput(again.form)).toEqual(review);
    expect(settledIds(readDoubts(content, again))).toHaveLength(6);
  });

  it("knows a confirmation as a change", () => {
    expect(reviewMark(start)).toBe(reviewMark({ ...start, confirmed: [] }));
    expect(reviewMark(start)).not.toBe(reviewMark({ ...start, confirmed: [id(101)] }));
  });
});

describe("uncertain places", () => {
  it("are all open at first", () => {
    expect(states(start.form)).toEqual(Array(6).fill("open"));
  });

  it("are settled by a correction, and opened again by undoing it", () => {
    expect(states(setFlour(start.form, "300 g mąki"))[1]).toBe("corrected");
    expect(states(setFlour(start.form, " [?] g mąki "))[1]).toBe("open");
    // Something unreadable is still left.
    expect(states(setFlour(start.form, "[?] dag mąki"))[1]).toBe("open");
    expect(states(start.form, [id(102)])[1]).toBe("confirmed");
  });

  it("stay with their line when it moves to another group or gets neighbours", () => {
    const moved = moveIngredient(
      moveIngredient(start.form.groups, FLOUR, "down"),
      FLOUR,
      "down",
    );
    expect(moved[1]!.ingredients.map((line) => line.id)).toContain(FLOUR);
    expect(states({ ...start.form, groups: moved })[1]).toBe("open");

    const [first] = start.form.groups;
    const { lines } = editLine(
      first!.ingredients,
      FLOUR,
      "2 jajka\n[?] g mąki",
      "ingredient",
    );
    const form = { ...start.form, groups: [{ ...first!, ingredients: lines }] };
    expect(lines.find((line) => line.id === FLOUR)?.text).toBe("[?] g mąki");
    expect(states(form)[1]).toBe("open");
  });

  it("disappear with their line, and only with it", () => {
    const form = { ...start.form, steps: [] };
    expect(states(form)).toEqual(["open", "open", "removed", "open", "open", "open"]);
  });

  it("of a tip are found in the common text", () => {
    expect(states({ ...start.form, tips: "Nowa.\n\nDobrze schłodzić." })[3]).toBe("open");
    expect(states({ ...start.form, tips: "Dobrze ogrzać." })[3]).toBe("corrected");
  });
});

it("names a missing part until it is filled in", () => {
  const without = { ...content, name: null, problems: ["NAME_MISSING" as const] };
  expect(missingParts(without, { ...start.form, name: " " })).toEqual(["NAME_MISSING"]);
  expect(missingParts(without, start.form)).toEqual([]);
});

it("does not ask for steps, also in an older draft that misses them", () => {
  const older = { ...content, steps: [], problems: ["STEPS_MISSING" as const] };
  expect(missingParts(older, { ...start.form, steps: [] })).toEqual([]);
});

const whole: ReviewedPart = {
  form: start.form,
  open: content.uncertainties,
  arePhotosUnclear: false,
};

describe("splitting", () => {
  const [first, second] = splitRecipe(whole, new Set([MILK, STEP, tipKey(0)]), " Krem ");

  it("gives every line to exactly one recipe, and the photographs to both", () => {
    const words = (form: RecipeForm) => [
      form.name,
      ...form.groups.flatMap((g) => g.ingredients.map(({ text }) => text)),
      ...form.steps.map(({ text }) => text),
      form.tips,
    ];
    expect(words(first.form)).toEqual(["Sernik", "[?] g mąki", "sól", "", ""]);
    expect(words(second.form)).toEqual([
      "Krem",
      "mleko",
      "Piec 40 minut.",
      "Dobrze schłodzić.",
    ]);
    expect(second.form.originalPhotos).toEqual(start.form.originalPhotos);
  });

  it("takes the uncertain places along", () => {
    const parts = ({ open }: ReviewedPart) => open.map(({ part }) => part);
    expect(parts(first)).toEqual(["name", "ingredient", "tip", "recipe"]);
    expect(parts(second)).toEqual(["step", "tip", "group", "recipe"]);
  });

  it("makes drafts that the API accepts, in which every place can be found", () => {
    const draft = toNewDraft(first, [content]);
    expect(importDraftContentSchema.parse(draft.content)).toEqual(draft.content);
    expect(draft.content.problems).toEqual([]);
    // The tip went to the other recipe, but the doubt stays visible.
    expect(draft.content.uncertainties.map(({ part }) => part)).toEqual([
      "name",
      "ingredient",
      "recipe",
      "recipe",
    ]);
    expect(toNewDraft(second, [content]).content.tips).toEqual(content.tips);
  });
});

describe("merging", () => {
  const cream: ReviewedPart = {
    form: {
      ...start.form,
      name: "Krem",
      groups: [{ id: id(20), name: null, ingredients: [{ id: id(21), text: "masło" }] }],
      steps: [{ id: id(22), text: "Ubić." }],
      tips: "",
      personalNotes: "Od cioci",
      tags: ["Święta"],
      originalPhotos: [
        { id: id(50), photo: photo(50) },
        { id: id(51), photo: photo(51) },
      ],
    },
    open: [doubt(8, "name", null), doubt(9, "ingredient", id(21))],
    arePhotosUnclear: false,
  };
  const { form, open } = mergeRecipes([whole, cream]);

  it("keeps everything, and each photograph once", () => {
    expect(form.name).toBe("Sernik");
    expect(form.groups.map(({ name }) => name)).toEqual([null, "Krem", "Krem"]);
    expect(form.steps.map(({ text }) => text)).toEqual(["Piec 40 minut.", "Ubić."]);
    expect(form.personalNotes).toBe("Od cioci");
    expect(form.tags).toEqual(["Święta"]);
    expect(form.originalPhotos.map(({ photo }) => photo?.id)).toEqual([id(50), id(51)]);
  });

  it("moves the doubt about the second name to the group that got it", () => {
    expect(open.slice(-2)).toMatchObject([
      { part: "group", lineId: id(20) },
      { part: "ingredient", lineId: id(21) },
    ]);
    expect(toNewDraft({ ...whole, form, open }, [content]).content.uncertainties).toEqual(
      open,
    );
  });
});

it("does not take the capital letter of a name for a correction", () => {
  const older = { ...content, name: "sernik" };
  const nameState = (name: string) =>
    readDoubts(older, { form: { ...start.form, name } }).find(
      ({ part }) => part === "name",
    )?.state;
  expect(nameState("Sernik")).toBe("open");
  expect(nameState("Sernik cioci")).toBe("corrected");
});
