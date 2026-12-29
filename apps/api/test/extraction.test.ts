import { describe, expect, it } from "vitest";
import {
  type ExtractedRecipe,
  readExtraction,
  type Source,
} from "../src/recognition/extraction";
import { numbersIn } from "../src/recognition/numbers";

const PHOTO = { photoCount: 1 };

const placek: ExtractedRecipe = {
  name: "Placek",
  ingredientGroups: [
    { name: "Ciasto", ingredients: [{ text: "300 g mąki" }, { text: "2 jajka" }] },
  ],
  steps: [{ text: "Wymieszać." }, { text: "Piec 40 minut." }],
  tips: ["Podawać na ciepło."],
  sourceImageIndexes: [0],
  uncertainties: [],
};

const read = (changes: Partial<ExtractedRecipe>, source: Source = PHOTO) =>
  readExtraction(
    JSON.stringify({ recipes: [{ ...placek, ...changes }], warnings: [] }),
    source,
  ).recipes;
const doubt = (fieldPath: string) => ({
  fieldPath,
  originalFragment: "?",
  suggestedReading: null,
  reason: "Niewyraźne pismo.",
  sourceImageIndex: 0,
});

describe("readExtraction", () => {
  it("keeps the text and gives every line its own id", () => {
    const [recipe] = read({});
    const { content, photoIndexes } = recipe!;
    expect(content).toMatchObject({
      name: "Placek",
      ingredientGroups: [
        { name: "Ciasto", ingredients: [{ text: "300 g mąki" }, { text: "2 jajka" }] },
      ],
      steps: [{ text: "Wymieszać." }, { text: "Piec 40 minut." }],
      tips: [{ text: "Podawać na ciepło." }],
      uncertainties: [],
      problems: [],
    });
    expect(photoIndexes).toEqual([0]);
    const ids = [
      ...content.ingredientGroups.flatMap(({ id, ingredients }) => [
        id,
        ...ingredients.map((line) => line.id),
      ]),
      ...content.steps.map(({ id }) => id),
      ...content.tips.map(({ id }) => id),
    ];
    expect(new Set(ids).size).toBe(6);
  });

  it.each([
    ["ingredientGroups[0].ingredients[1].text", "ingredient"],
    ["recipes[0].ingredientGroups[0].ingredients[1]", "ingredient"],
    ["/ingredientGroups/0/ingredients/1/text", "ingredient"],
    ["ingredientGroups[0].name", "group"],
    ["steps[1].text", "step"],
    ["tips[0]", "tip"],
    ["name", "name"],
    ["recipes[0].name", "name"],
  ])("finds the place of an uncertainty at %s", (path, part) => {
    const { content } = read({ uncertainties: [doubt(path)] })[0]!;
    const ids = {
      ingredient: content.ingredientGroups[0]!.ingredients[1]!.id,
      group: content.ingredientGroups[0]!.id,
      step: content.steps[1]!.id,
      tip: content.tips[0]!.id,
      name: null,
    };
    expect(content.uncertainties).toEqual([
      expect.objectContaining({ part, lineId: ids[part as keyof typeof ids] }),
    ]);
  });

  it("points to the right line when a blank one before it is dropped", () => {
    const { content } = read({
      steps: [{ text: " " }, { text: "Piec." }],
      uncertainties: [doubt("steps[1].text")],
    })[0]!;
    expect(content.steps).toHaveLength(1);
    expect(content.uncertainties[0]).toMatchObject({
      part: "step",
      lineId: content.steps[0]!.id,
    });
  });

  it("keeps an uncertainty whose place does not exist", () => {
    const { content } = read({ uncertainties: [doubt("steps[9].text")] })[0]!;
    expect(content.uncertainties).toEqual([
      expect.objectContaining({
        part: "recipe",
        lineId: null,
        reason: "Niewyraźne pismo.",
      }),
    ]);
  });

  it("reports an unreadable mark that the AI did not report", () => {
    const { content } = read({ steps: [{ text: "Piec [?] minut." }] })[0]!;
    expect(content.uncertainties).toEqual([
      expect.objectContaining({ part: "step", originalFragment: "Piec [?] minut." }),
    ]);
  });

  it("reports a number that a pasted text does not contain", () => {
    const text = "Placek: 300 g mąki, 2 jajka. Piec 1/2 godziny.";
    const { content } = read(
      {
        steps: [{ text: "Piec ½ godziny." }, { text: "Studzić 10 minut." }],
        sourceImageIndexes: [],
      },
      { text },
    )[0]!;
    expect(content.uncertainties).toEqual([
      expect.objectContaining({ lineId: content.steps[1]!.id }),
    ]);
  });

  it("accepts an incomplete recipe and says what is missing", () => {
    const [recipe] = read({ name: " ", ingredientGroups: [], steps: [] });
    expect(recipe!.content.problems).toEqual(["NAME_MISSING", "INGREDIENTS_MISSING"]);
  });

  it("has nothing to say about a recipe without steps", () => {
    const { content } = read({ steps: [] })[0]!;
    expect(content).toMatchObject({ steps: [], problems: [] });
  });

  it("drops a recipe without any content, but not one that is only unreadable", () => {
    const nothing = { name: null, ingredientGroups: [], steps: [], tips: [] };
    expect(read(nothing)).toEqual([]);
    expect(read({ ...nothing, uncertainties: [doubt("name")] })).toHaveLength(1);
  });

  it.each([
    [[2, 0], 3, [0, 2], false],
    [[0, 3], 3, [0, 1, 2], true],
    [[-1], 3, [0, 1, 2], true],
    [[1, 1], 3, [0, 1, 2], true],
    [[], 3, [0, 1, 2], true],
    // With one photograph, there is no doubt.
    [[1], 1, [0], false],
  ])("checks the photographs %j of %i", (indexes, photoCount, expected, isUnclear) => {
    const [recipe] = read({ sourceImageIndexes: indexes }, { photoCount });
    expect(recipe!.photoIndexes).toEqual(expected);
    expect(recipe!.content.problems.includes("PHOTOS_UNCLEAR")).toBe(isUnclear);
  });

  it.each([
    ["text that is not JSON", "Oto przepis na tajny placek"],
    ["an answer that was cut off", '{"recipes": [{"name": "Tajny'],
    ["a missing field", '{"recipes": [{"name": "Tajny"}], "warnings": []}'],
    ["an extra field", '{"recipes": [], "warnings": [], "tajny": 1}'],
  ])("refuses %s without quoting it", (_name, text) => {
    let message = "";
    try {
      readExtraction(text, PHOTO);
    } catch (error) {
      expect(error).toMatchObject({ code: "RESULT_INVALID" });
      message = (error as Error).message;
    }
    expect(message).not.toBe("");
    expect(message).not.toContain("Tajny");
    expect(message).not.toContain("placek");
  });
});

describe("numbersIn", () => {
  it.each([
    ["1½ szklanki", ["1", "1/2"]],
    ["1 1/2 cups", ["1", "1/2"]],
    ["pół kostki", ["1/2"]],
    ["półmisek", []],
    ["0,75 l i 2.5 kg", ["0.75", "2.5"]],
    ["2–3 łyżki, 180°C", ["2", "3", "180"]],
  ])("reads %s", (text, numbers) => expect(numbersIn(text)).toEqual(numbers));
});

it("begins the name with a capital letter", () => {
  expect(read({ name: "żurek babci" })[0]?.content.name).toBe("Żurek babci");
});
