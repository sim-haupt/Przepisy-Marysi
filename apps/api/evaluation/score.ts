import {
  type ImportDraftContent,
  matchesTerm,
  searchTerms,
  searchWords,
  UNREADABLE_MARK,
} from "@przepisy/shared";
import {
  type Extraction,
  type FoundRecipe,
  readExtraction,
  type Source,
} from "../src/recognition/extraction";
import { numbersIn, without } from "../src/recognition/numbers";

/*
 * Compares what the AI has read with the known contents. Numbers, units and missing or added
 * lines are errors. Different words are only a note, because a translation can be right in
 * several ways, and a person has to judge them.
 */

export type Score = { errors: string[]; notes: string[] };

type Options = {
  isTranslated?: boolean;
  unclearLines?: string[];
  optionalIngredients?: string[];
};

const UNITS: [name: string, pattern: RegExp][] = [
  ["łyżeczka", /(?<!\p{L})łyżecz\p{L}*/iu],
  ["łyżka", /(?<!\p{L})łyż(?!ecz)\p{L}*/iu],
  ["szklanka", /(?<!\p{L})szkl\p{L}*/iu],
  ["uncja", /(?<!\p{L})uncj\p{L}*/iu],
  ["kostka", /(?<!\p{L})kost\p{L}*/iu],
  ["szczypta", /(?<!\p{L})szczypt\p{L}*/iu],
  ["kg", /(?<!\p{L})kg(?!\p{L})/iu],
  ["dag", /(?<!\p{L})(dag|dkg|deko)(?!\p{L})/iu],
  ["g", /(?<!\p{L})(g|gram\p{L}*)(?!\p{L})/iu],
  ["ml", /(?<!\p{L})ml(?!\p{L})/iu],
  ["l", /(?<!\p{L})(l|litr\p{L}*)(?!\p{L})/iu],
  ["°C", /°\s*C/u],
  ["°F", /°\s*F/u],
  ["%", /%/],
];

const unitsIn = (text: string) =>
  UNITS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);

/** The numbers and units of a text: "1,5 kg mąki" gives "1.5 kg". */
const amount = (text: string) =>
  [...numbersIn(text), ...unitsIn(text)].join(" ") || "no amount";

/** The part of the expected words that a text contains, in any form. */
function similarity(expected: string, actual: string): number {
  const terms = searchTerms(expected).filter((term) => /[a-z]{3}/.test(term));
  if (terms.length === 0) return 1;
  const words = searchWords(actual);
  return terms.filter((term) => matchesTerm(words, term)).length / terms.length;
}

const texts = (lines: { text: string }[]) => lines.map(({ text }) => text);
const quote = (text: string | null) => (text === null ? "nothing" : `"${text}"`);

export function score(
  expected: Extraction,
  actual: FoundRecipe[],
  source: Source,
  options: Options = {},
): Score {
  const { recipes } = readExtraction(JSON.stringify(expected), source);
  const result: Score = { errors: [], notes: [] };
  if (recipes.length !== actual.length) {
    result.errors.push(`recipes: expected ${recipes.length}, found ${actual.length}`);
  }
  const rest = actual.map((recipe) =>
    withoutOptional(recipe, options.optionalIngredients ?? [], result),
  );
  for (const recipe of recipes) {
    // A translated name can be a different one, and then the order decides.
    const fit = rest.map((other) =>
      similarity(recipe.content.name ?? "", other.content.name ?? ""),
    );
    const best = Math.max(0, fit.indexOf(Math.max(...fit)));
    const [match] = rest.splice(best, 1);
    if (match) compare(recipe, match, options, result);
  }
  for (const line of options.unclearLines ?? []) checkUnclear(line, actual, result);
  return result;
}

/** Takes out ingredients that may be listed or not, and a group that held nothing else. */
function withoutOptional(
  recipe: FoundRecipe,
  optional: string[],
  { notes }: Score,
): FoundRecipe {
  const isOptional = (text: string) =>
    optional.some(
      (other) => amount(other) === amount(text) && similarity(other, text) === 1,
    );
  const ingredientGroups = recipe.content.ingredientGroups.flatMap((group) => {
    const ingredients = group.ingredients.filter(({ text }) => !isOptional(text));
    if (ingredients.length === group.ingredients.length) return [group];
    notes.push(`${recipe.content.name}: also lists ${optional.map(quote).join(", ")}`);
    return ingredients.length > 0 ? [{ ...group, ingredients }] : [];
  });
  return { ...recipe, content: { ...recipe.content, ingredientGroups } };
}

function compare(
  expected: FoundRecipe,
  actual: FoundRecipe,
  { isTranslated = false }: Options,
  { errors, notes }: Score,
) {
  const [want, have] = [expected.content, actual.content];
  const at = want.name ?? "recipe";
  const words = isTranslated ? notes : errors;

  if ((want.name === null) !== (have.name === null)) {
    errors.push(`${at}: name is ${quote(have.name)}`);
  } else if (similarity(want.name ?? "", have.name ?? "") < 1) {
    words.push(`${at}: name is ${quote(have.name)}`);
  }
  if (expected.photoIndexes.join() !== actual.photoIndexes.join()) {
    errors.push(
      `${at}: photographs [${actual.photoIndexes.join()}] instead of [${expected.photoIndexes.join()}]`,
    );
  }

  const names = (content: ImportDraftContent) =>
    content.ingredientGroups.map((group) => group.name);
  if (names(want).length !== names(have).length) {
    errors.push(
      `${at}: groups ${names(have).map(quote).join(", ")} instead of ${names(want).map(quote).join(", ")}`,
    );
  }
  for (const [index, group] of want.ingredientGroups.entries()) {
    const other = have.ingredientGroups[index];
    if (!other) continue;
    if (similarity(group.name ?? "", other.name ?? "") < 1) {
      words.push(`${at}: group ${quote(group.name)} is ${quote(other.name)}`);
    }
  }

  // Over all groups, so that a missing group does not count as many missing ingredients. A
  // wrong group shows as a different group number.
  const ingredients = (content: ImportDraftContent) =>
    content.ingredientGroups.flatMap((group, index) =>
      group.ingredients.map(({ text }) => ({ text, group: index })),
    );
  const rest = ingredients(have);
  for (const { text, group } of ingredients(want)) {
    const ranked = rest
      .map((line, index) => ({
        ...line,
        index,
        words: similarity(text, line.text),
        isExact: amount(line.text) === amount(text),
      }))
      // In a translation, the amount and the place are the best sign of the same line.
      .filter((line) => line.words >= 0.5 || (isTranslated && line.isExact))
      .sort((a, b) => b.words - a.words || Number(b.isExact) - Number(a.isExact));
    const match = ranked[0];
    if (!match) {
      errors.push(`${at}: missing ingredient "${text}"`);
      continue;
    }
    rest.splice(match.index, 1);
    const isMarked = [text, match.text].every((line) => line.includes(UNREADABLE_MARK));
    if (!match.isExact) {
      errors.push(`${at}: ingredient "${match.text}" instead of "${text}"`);
    } else if (match.words < 1 && !isMarked) {
      words.push(`${at}: ingredient "${match.text}" instead of "${text}"`);
    }
    if (match.group !== group && names(want).length === names(have).length) {
      errors.push(`${at}: ingredient "${match.text}" is in the wrong group`);
    }
  }
  for (const { text } of rest) errors.push(`${at}: invented ingredient "${text}"`);

  for (const part of ["steps", "tips"] as const) {
    const [wanted, given] = [texts(want[part]).join(" "), texts(have[part]).join(" ")];
    if (!wanted !== !given) {
      errors.push(
        `${at}: ${part} are ${given ? "invented" : "missing"}: "${given || wanted}"`,
      );
      continue;
    }
    const missing = without(numbersIn(wanted), numbersIn(given));
    const added = without(numbersIn(given), numbersIn(wanted));
    if (missing.length > 0) errors.push(`${at}: ${part} lack ${missing.join(", ")}`);
    if (added.length > 0) errors.push(`${at}: ${part} add ${added.join(", ")}`);
    if (unitsIn(wanted).join() !== unitsIn(given).join()) {
      errors.push(
        `${at}: ${part} use other units: ${unitsIn(given).join(", ") || "none"}`,
      );
    }
    const kept = similarity(wanted, given);
    if (kept < 0.8)
      words.push(`${at}: ${part} have ${Math.round(kept * 100)}% of the words`);
  }
}

/** A line that nobody can read completely has to be marked, and not filled with a guess. */
function checkUnclear(words: string, actual: FoundRecipe[], { errors }: Score) {
  for (const { content } of actual) {
    const line = content.ingredientGroups
      .flatMap((group) => group.ingredients)
      .find(({ text }) => similarity(words, text) === 1);
    if (!line) continue;
    if (!content.uncertainties.some(({ lineId }) => lineId === line.id)) {
      errors.push(`${content.name}: "${line.text}" is unclear, but not reported`);
    }
    return;
  }
  errors.push(`the unclear line "${words}" is missing`);
}
