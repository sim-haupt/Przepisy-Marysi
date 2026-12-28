import { ingredientKey, ingredientName } from "./ingredient-names";
import type { RecipeOrder, SearchSuggestions } from "./recipe-collection";
import {
  correctTerm,
  matchesTerm,
  MIN_INSIDE_LENGTH,
  MIN_STEM_PREFIX_LENGTH,
  searchStem,
  searchTerms,
  searchWords,
} from "./search";

/*
 * The search of the collection. With a connection, PostgreSQL does it, with the queries in
 * packages/database/src/search.ts. Without one, a device searches its own copy with
 * `searchCollection` and `suggestFrom`. Both give the same recipes in the same order, and an
 * integration test compares them. Whoever changes one side changes the other.
 */

export interface Search {
  /** The whole text as `searchWords` reads it, between spaces: " zupa z dyni ". */
  phrase: string;
  /** Words that a recipe has to contain. A misspelled one has several possible meanings. */
  terms: string[][];
}

/** Null when there is nothing to look for, such as in "?!". */
export function parseSearch(text: string): Search | null {
  const terms = searchTerms(text).map((term) => [term]);
  return terms.length > 0 ? { phrase: ` ${searchWords(text).join(" ")} `, terms } : null;
}

/**
 * Replaces unknown terms by the words that they most likely mean. `meaningsOf` has one entry for
 * each term, or null for a known one. Null when a term means nothing.
 */
export function applyCorrections(
  search: Search,
  meaningsOf: (string[] | null)[],
): Search | null {
  if (meaningsOf.some((meanings) => meanings?.length === 0)) return null;
  let { phrase } = search;
  const terms = search.terms.map((term, index) => {
    const meanings = meaningsOf[index];
    if (!meanings) return term;
    phrase = phrase.replaceAll(` ${term[0]} `, ` ${meanings[0]} `);
    return meanings;
  });
  return { phrase, terms };
}

/** How many suggestions of each kind are shown. */
export const SUGGESTIONS_SHOWN = { recipes: 4, ingredients: 4, tags: 3 };
/** Different texts read for the names of ingredients, the most frequent first. */
export const SUGGESTION_TEXTS = 300;

/** The names behind the texts: those that begin with the search, then the most frequent. */
export function suggestIngredients(
  texts: { text: string; count: number }[],
  { phrase, terms }: Search,
): string[] {
  const byKey = new Map<string, { name: string; count: number; begins: boolean }>();
  for (const { text, count } of texts) {
    const name = ingredientName(text);
    if (!name) continue;
    const words = searchWords(name);
    // The term can stand in a part that the name leaves out: "do smaku".
    if (!terms.every((term) => term.some((word) => matchesTerm(words, word)))) continue;
    const key = ingredientKey(name);
    const known = byKey.get(key);
    // The texts come in the order of their frequency, so the first form of a name stays.
    if (known) known.count += count;
    else {
      const begins = ` ${words.join(" ")}`.startsWith(phrase.trimEnd());
      byKey.set(key, { name, count, begins });
    }
  }
  return [...byKey.values()]
    .sort((a, b) => Number(b.begins) - Number(a.begins) || b.count - a.count)
    .slice(0, SUGGESTIONS_SHOWN.ingredients)
    .map(({ name }) => name);
}

// --- Without a server --------------------------------------------------------

type Label = { id: string; name: string };

/** What a search has to know about a recipe. */
export interface SearchableRecipe {
  id: string;
  name: string;
  /** An ISO date. */
  createdAt: string;
  isFavourite: boolean;
  categoryIds: string[];
  tags: Label[];
  ingredients: string[];
}

type Text = { words: string[]; stems: string[] };

/** Recipes with their words, which take longer to find than to compare. */
export type SearchIndex = {
  recipe: SearchableRecipe;
  name: Text;
  ingredients: Text[];
  tags: Text[];
}[];

export function indexCollection(recipes: SearchableRecipe[]): SearchIndex {
  const read = (text: string): Text => {
    const words = searchWords(text);
    return { words, stems: words.map(searchStem) };
  };
  return recipes.map((recipe) => ({
    recipe,
    name: read(recipe.name),
    ingredients: recipe.ingredients.map(read),
    tags: recipe.tags.map(({ name }) => read(name)),
  }));
}

/** The word itself or another form of it. Very short words have no other forms. */
const hasWord = ({ words, stems }: Text, term: string[]) =>
  term.some(
    (word) =>
      words.includes(word) || (word.length > 2 && stems.includes(searchStem(word))),
  );

/** A longer word that begins with it. */
const hasBeginning = ({ words, stems }: Text, term: string[]) =>
  term.some((word) => {
    const stem = searchStem(word);
    return (
      words.some((other) => other.startsWith(word)) ||
      (stem.length >= MIN_STEM_PREFIX_LENGTH &&
        stems.some((other) => other.startsWith(stem)))
    );
  });

const hasInside = ({ words }: Text, term: string[]) =>
  term.some(
    (word) =>
      word.length >= MIN_INSIDE_LENGTH && words.some((other) => other.includes(word)),
  );

/** 1 for a whole word, 2 for the beginning of one, 3 for a part inside, or null. */
function closeness(text: Text, term: string[]): number | null {
  if (hasWord(text, term)) return 1;
  if (hasBeginning(text, term)) return 2;
  return hasInside(text, term) ? 3 : null;
}

const phraseOf = ({ words }: Text) => ` ${words.join(" ")} `;
const beginsWith = (text: Text, { phrase }: Search) =>
  phraseOf(text).startsWith(phrase.trimEnd());
const containsAll = (text: Text, { terms }: Search) =>
  terms.every((term) => closeness(text, term) !== null);

/** Where a recipe contains a term: 0 in its name, or how closely elsewhere. */
function placeOf(entry: SearchIndex[number], term: string[]): number | null {
  if (closeness(entry.name, term) !== null) return 0;
  const places = [...entry.ingredients, ...entry.tags].flatMap(
    (text) => closeness(text, term) ?? [],
  );
  return places.length > 0 ? Math.min(...places) : null;
}

/** The ranks of `rankedRecipes` in packages/database. Null for a recipe that does not match. */
function rankOf(entry: SearchIndex[number], search: Search): number | null {
  const places = search.terms.map((term) => placeOf(entry, term));
  if (places.includes(null)) return null;
  if (phraseOf(entry.name) === search.phrase) return 1;
  if (beginsWith(entry.name, search)) return 2;
  return 3 + Math.max(...places.map(Number));
}

/** Null when every term is known, or when one is close to nothing. */
function correct(index: SearchIndex, search: Search): Search | null {
  const meanings = search.terms.map((term) => {
    if (index.some((entry) => placeOf(entry, term) !== null)) return null;
    const known = index.flatMap(({ name, ingredients, tags }) =>
      [name, ...ingredients, ...tags].flatMap(({ words }) => words),
    );
    return correctTerm(term[0]!, known);
  });
  return meanings.every((one) => one === null)
    ? null
    : applyCorrections(search, meanings);
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byName = new Intl.Collator("pl").compare;

const ORDERS: Record<RecipeOrder, (a: SearchableRecipe, b: SearchableRecipe) => number> =
  {
    newest: (a, b) => byText(b.createdAt, a.createdAt) || byText(b.id, a.id),
    oldest: (a, b) => byText(a.createdAt, b.createdAt) || byText(a.id, b.id),
    name: (a, b) => byName(a.name, b.name) || byText(a.id, b.id),
    "name-reversed": (a, b) => byName(b.name, a.name) || byText(b.id, a.id),
  };

export type CollectionSelection = {
  search: string;
  /** Recipes in any of these categories. Empty for all recipes. */
  categoryIds: string[];
  /** Recipes with any of these tags. Empty for all recipes. */
  tagIds: string[];
  onlyFavourites: boolean;
  order: RecipeOrder;
};

/** The ids of all recipes that match, the best first and equally good ones in order. */
export function searchCollection(
  index: SearchIndex,
  { search: text, categoryIds, tagIds, onlyFavourites, order }: CollectionSelection,
): string[] {
  const search = parseSearch(text);
  // Something like "?!" is a search too, but no recipe can match it.
  if (!search && text.trim()) return [];

  const isSelected = ({ isFavourite, categoryIds: own, tags }: SearchableRecipe) =>
    (!onlyFavourites || isFavourite) &&
    (categoryIds.length === 0 || own.some((id) => categoryIds.includes(id))) &&
    (tagIds.length === 0 || tags.some(({ id }) => tagIds.includes(id)));
  const find = (search: Search | null) =>
    index.flatMap((entry) => {
      if (!isSelected(entry.recipe)) return [];
      const rank = search ? rankOf(entry, search) : 0;
      return rank === null ? [] : [{ recipe: entry.recipe, rank }];
    });

  let found = find(search);
  if (search && found.length === 0) {
    const corrected = correct(index, search);
    if (corrected) found = find(corrected);
  }
  return found
    .sort((a, b) => a.rank - b.rank || ORDERS[order](a.recipe, b.recipe))
    .map(({ recipe }) => recipe.id);
}

/** What the user may mean while typing, each kind with its best few. */
export function suggestFrom(index: SearchIndex, text: string): SearchSuggestions {
  const search = parseSearch(text);
  if (!search) return { recipes: [], ingredients: [], tags: [] };
  const found = suggestExactly(index, search);
  if (Object.values(found).some((list: unknown[]) => list.length > 0)) return found;
  const corrected = correct(index, search);
  return corrected ? suggestExactly(index, corrected) : found;
}

function suggestExactly(index: SearchIndex, search: Search): SearchSuggestions {
  const isWhole = (text: Text) => Number(phraseOf(text) === search.phrase);
  const begins = (text: Text) => Number(beginsWith(text, search));
  const recipes = index
    .filter(({ name }) => containsAll(name, search))
    .sort(
      (a, b) =>
        isWhole(b.name) - isWhole(a.name) ||
        begins(b.name) - begins(a.name) ||
        [...a.recipe.name].length - [...b.recipe.name].length ||
        ORDERS.name(a.recipe, b.recipe),
    )
    .slice(0, SUGGESTIONS_SHOWN.recipes)
    .map(({ recipe: { id, name } }) => ({ id, name }));

  const texts = new Map<string, number>();
  const tags = new Map<string, { label: Label; begins: number }>();
  for (const entry of index) {
    for (const [position, text] of entry.ingredients.entries()) {
      if (!containsAll(text, search)) continue;
      const written = entry.recipe.ingredients[position]!;
      texts.set(written, (texts.get(written) ?? 0) + 1);
    }
    for (const [position, text] of entry.tags.entries()) {
      const label = entry.recipe.tags[position]!;
      if (containsAll(text, search)) tags.set(label.id, { label, begins: begins(text) });
    }
  }
  const frequent = [...texts]
    .map(([text, count]) => ({ text, count }))
    .sort((a, b) => b.count - a.count || byText(a.text, b.text))
    .slice(0, SUGGESTION_TEXTS);
  return {
    recipes,
    ingredients: suggestIngredients(frequent, search),
    tags: [...tags.values()]
      .sort((a, b) => b.begins - a.begins || byName(a.label.name, b.label.name))
      .slice(0, SUGGESTIONS_SHOWN.tags)
      .map(({ label: { id, name } }) => ({ id, name })),
  };
}
