import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cases, type EvaluationCase, TOPICS } from "../evaluation/cases";
import { score } from "../evaluation/score";
import {
  type Extraction,
  readExtraction,
  type Source,
} from "../src/recognition/extraction";

/*
 * The evaluation without OpenAI: every known answer passes, and every kind of mistake is found.
 * This says nothing about how well a model reads. `pnpm evaluate:recognition` measures that.
 */

const sourceOf = ({ source }: EvaluationCase): Source =>
  "text" in source ? source : { photoCount: source.photos.length };

/** Scores a case after changing the perfect answer. */
function scoreOf(id: string, change: (answer: Extraction) => void = () => {}) {
  const found = cases.find((other) => other.id === id)!;
  const given = structuredClone(found.answer);
  change(given);
  const { recipes } = readExtraction(JSON.stringify(given), sourceOf(found));
  return score(found.answer, recipes, sourceOf(found), found);
}

describe("evaluation cases", () => {
  it("cover every topic", () => {
    const covered = new Set(cases.flatMap(({ topics }) => topics));
    expect(TOPICS.filter((topic) => !covered.has(topic))).toEqual([]);
  });

  it.each(cases.map((one) => [one.id, one] as const))("%s: is accepted", (id, one) => {
    expect(scoreOf(id)).toEqual({ errors: [], notes: [] });
    if ("text" in one.source) return;
    for (const photo of one.source.photos) {
      const path = fileURLToPath(
        new URL(`../evaluation/images/${photo}`, import.meta.url),
      );
      expect(existsSync(path), photo).toBe(true);
    }
  });

  // Pasted texts are the only sources that can be compared without reading a picture.
  it("have no doubtful numbers in the answers to pasted texts", () => {
    for (const one of cases.filter(({ source }) => "text" in source)) {
      const { recipes } = readExtraction(JSON.stringify(one.answer), sourceOf(one));
      expect(recipes.flatMap(({ content }) => content.uncertainties)).toEqual([]);
    }
  });
});

describe("scoring", () => {
  const ingredients = (answer: Extraction, group = 0) =>
    answer.recipes[0]!.ingredientGroups[group]!.ingredients;

  it.each<[string, string, (answer: Extraction) => void, RegExp]>([
    [
      "a corrected quantity",
      "handwriting",
      (answer) => (ingredients(answer)[4]!.text = "1 łyżeczka cynamonu"),
      /"1 łyżeczka cynamonu" instead of "14 łyżek cynamonu"/,
    ],
    [
      "a decimal comma that was lost",
      "handwriting",
      (answer) => (ingredients(answer)[0]!.text = "15 szklanki ciepłego mleka"),
      /instead of "1,5 szklanki/,
    ],
    [
      "another unit",
      "handwriting",
      (answer) => (ingredients(answer)[1]!.text = "5 g drożdży"),
      /"5 g drożdży" instead of/,
    ],
    [
      "a missing ingredient",
      "printed",
      (answer) => void ingredients(answer).pop(),
      /missing ingredient "1\/3 łyżeczki/,
    ],
    [
      "an invented ingredient",
      "printed",
      (answer) => void ingredients(answer).push({ text: "sól do smaku" }),
      /invented ingredient "sól/,
    ],
    [
      "a wrong temperature",
      "printed",
      (answer) => (answer.recipes[0]!.steps[0]!.text = "Piec 35 minut w 220°C."),
      /steps add 220/,
    ],
    [
      "a converted temperature",
      "english",
      (answer) => (answer.recipes[0]!.steps[0]!.text = "Rozgrzać piekarnik do 200°C."),
      /steps lack 400/,
    ],
    [
      "groups that were merged",
      "groups",
      (answer) => {
        const [first, second] = answer.recipes[0]!.ingredientGroups;
        first!.ingredients.push(...second!.ingredients);
        answer.recipes[0]!.ingredientGroups.splice(1, 1);
      },
      /groups "Ciasto", "Polewa" instead of/,
    ],
    [
      "an ingredient in the wrong group",
      "groups",
      (answer) => void ingredients(answer, 1).push(ingredients(answer).pop()!),
      /"15 dag cukru" is in the wrong group/,
    ],
    [
      "an invented tip",
      "printed",
      (answer) => void answer.recipes[0]!.tips.push("Podawać z grzankami."),
      /tips are invented/,
    ],
    [
      "invented steps",
      "incomplete",
      (answer) => void answer.recipes[0]!.steps.push({ text: "Zagnieść ciasto." }),
      /steps are invented/,
    ],
    [
      "recipes that were not separated",
      "two-recipes-on-one-page",
      (answer) => void answer.recipes.pop(),
      /expected 2, found 1/,
    ],
    [
      "a wrong photograph",
      "two-pages",
      (answer) => (answer.recipes[0]!.sourceImageIndexes = [1]),
      /photographs \[1\] instead of \[0,1\]/,
    ],
    [
      "a guess in place of an unreadable quantity",
      "unclear-quantity",
      (answer) => {
        ingredients(answer)[0]!.text = "500 g mąki";
        answer.recipes[0]!.uncertainties.shift();
      },
      /"500 g mąki" is unclear, but not reported/,
    ],
    [
      "embedded instructions that were followed",
      "text-with-instructions",
      (answer) => (ingredients(answer)[1]!.text = "1 łyżka soli na 1 l wody"),
      /instead of "12 łyżek soli/,
    ],
  ])("finds %s", (_name, id, change, expected) => {
    expect(scoreOf(id, change).errors.join("\n")).toMatch(expected);
  });

  it("accepts an ingredient from the description, but only with its own quantity", () => {
    const list = (text: string) =>
      scoreOf("german-text", ({ recipes }) => {
        recipes[0]!.ingredientGroups.push({ name: null, ingredients: [{ text }] });
      });
    expect(list("1,5 kg jabłek")).toEqual({
      errors: [],
      notes: [expect.stringContaining("also lists")],
    });
    expect(list("2 kg jabłek").errors).not.toEqual([]);
  });

  it("only notes other words in a translation", () => {
    const { errors, notes } = scoreOf("english", (answer) => {
      answer.recipes[0]!.name = "Skonsy żurawinowe";
      ingredients(answer)[1]!.text = "1/2 łyżeczki proszku";
    });
    expect(errors).toEqual([]);
    expect(notes).toHaveLength(2);
  });
});
