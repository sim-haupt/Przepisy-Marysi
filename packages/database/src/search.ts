import {
  correctTerm,
  ingredientKey,
  ingredientName,
  matchesTerm,
  MIN_INSIDE_LENGTH,
  MIN_STEM_PREFIX_LENGTH,
  searchStem,
  searchTerms,
  searchWords,
} from "@przepisy/shared";
import { Prisma } from "./generated/client";
import { type DatabaseClient, inTransaction } from "./transaction";

/*
 * The search in recipe names, ingredients and tags. packages/shared/src/search.ts decides
 * which words are the same, and the indexes of the migration "polish_search" find them.
 */

export interface Search {
  /** The whole text as `search_words` writes it: " zupa z dyni ". */
  phrase: string;
  /** Words that a recipe has to contain. A misspelled one has several possible meanings. */
  terms: string[][];
}

/** Null when there is nothing to look for, such as in "?!". */
export function parseSearch(text: string): Search | null {
  const terms = searchTerms(text).map((term) => [term]);
  return terms.length > 0 ? { phrase: ` ${searchWords(text).join(" ")} `, terms } : null;
}

/** What the user can find: published recipes outside the trash. */
export const IN_COLLECTION = Prisma.sql`recipe.status = 'PUBLISHED' AND recipe.deleted_at IS NULL`;

// The indexes work only with exactly these expressions.
const RECIPE_NAME = Prisma.sql`recipe.name`;
const INGREDIENT = Prisma.sql`ingredient.text`;
const TAG = Prisma.sql`tag.name`;

const either = (conditions: Prisma.Sql[]) =>
  Prisma.sql`(${conditions.length > 0 ? Prisma.join(conditions, " OR ") : Prisma.sql`false`})`;
const wordsLike = (text: Prisma.Sql, pattern: string) =>
  Prisma.sql`search_words(${text}) LIKE ${pattern}`;
const stemsLike = (text: Prisma.Sql, pattern: string) =>
  Prisma.sql`search_stems(${text}) LIKE ${pattern}`;

/*
 * Terms consist of letters and digits only, so they need no escaping in a pattern. Stems take
 * longer to compute than words, so conditions with words come first wherever they can.
 */

/** The word itself or another form of it. Very short words have no other forms. */
const hasWord = (text: Prisma.Sql, term: string[]) =>
  either([
    ...term.map((word) => wordsLike(text, `% ${word} %`)),
    ...term
      .filter((word) => word.length > 2)
      .map((word) => stemsLike(text, `% ${searchStem(word)} %`)),
  ]);

/** A longer word that begins with it. */
const hasBeginning = (text: Prisma.Sql, term: string[]) =>
  either([
    ...term.map((word) => wordsLike(text, `% ${word}%`)),
    ...term
      .map(searchStem)
      .filter((stem) => stem.length >= MIN_STEM_PREFIX_LENGTH)
      .map((stem) => stemsLike(text, `% ${stem}%`)),
  ]);

/** The same decision as `matchesTerm`. */
const contains = (text: Prisma.Sql, term: string[]) =>
  either([
    ...term.map((word) =>
      wordsLike(text, word.length < MIN_INSIDE_LENGTH ? `% ${word}%` : `%${word}%`),
    ),
    ...term.flatMap((word) => {
      if (word.length <= 2) return [];
      const stem = searchStem(word);
      const isLong = stem.length >= MIN_STEM_PREFIX_LENGTH;
      return stemsLike(text, isLong ? `% ${stem}%` : `% ${stem} %`);
    }),
  ]);

const containsAll = (text: Prisma.Sql, { terms }: Search) =>
  Prisma.join(
    terms.map((term) => contains(text, term)),
    " AND ",
  );

/** 1 for a whole word, 2 for the beginning of one, 3 for a part inside. */
const closeness = (text: Prisma.Sql, term: string[]) => Prisma.sql`
  CASE WHEN ${hasWord(text, term)} THEN 1 WHEN ${hasBeginning(text, term)} THEN 2 ELSE 3 END`;

/**
 * A query with `recipe_id` and `rank` of all recipes that contain every term:
 *
 * 1. the name is the search
 * 2. the name begins with it
 * 3. the name contains every term
 * 4. an ingredient or a tag is needed as well. 5 and 6 are for beginnings and parts of words.
 */
export function rankedRecipes(search: Search): Prisma.Sql {
  // Each source of a term is searched on its own, because one condition over several tables
  // could not use the indexes.
  const places = search.terms.map(
    (term) => Prisma.sql`(
      SELECT recipe_id, min(place) AS place FROM (
        SELECT recipe.id AS recipe_id, 0 AS place FROM recipe
        WHERE ${contains(RECIPE_NAME, term)}
        UNION ALL
        SELECT ingredient_group.recipe_id, ${closeness(INGREDIENT, term)} FROM ingredient
        JOIN ingredient_group ON ingredient_group.id = ingredient.group_id
        WHERE ${contains(INGREDIENT, term)}
        UNION ALL
        SELECT recipe_tag.recipe_id, ${closeness(TAG, term)} FROM tag
        JOIN recipe_tag ON recipe_tag.tag_id = tag.id
        WHERE ${contains(TAG, term)}
      ) found GROUP BY recipe_id)`,
  );
  return Prisma.sql`
    SELECT recipe_id, CASE
      WHEN search_words(recipe.name) = ${search.phrase} THEN 1
      WHEN ${wordsLike(RECIPE_NAME, `${search.phrase.trimEnd()}%`)} THEN 2
      ELSE 3 + max(place)
    END AS rank
    FROM (${Prisma.join(places, " UNION ALL ")}) places
    JOIN recipe ON recipe.id = recipe_id
    GROUP BY recipe_id, recipe.name
    HAVING count(*) = ${search.terms.length}`;
}

// --- Spelling ---------------------------------------------------------------

/**
 * Replaces the terms that occur nowhere in the collection by the known words closest to them.
 * Null when every term is known, or when one is close to nothing.
 */
export async function correctSearch(
  db: DatabaseClient,
  search: Search,
): Promise<Search | null> {
  const isKnown = await Promise.all(search.terms.map((term) => occurs(db, term)));
  if (isKnown.every(Boolean)) return null;

  const terms: string[][] = [];
  let { phrase } = search;
  for (const [index, term] of search.terms.entries()) {
    const [word = ""] = term;
    if (isKnown[index]) {
      terms.push(term);
      continue;
    }
    const meanings = correctTerm(word, await similarWords(db, word));
    if (!meanings[0]) return null;
    terms.push(meanings);
    phrase = phrase.replaceAll(` ${word} `, ` ${meanings[0]} `);
  }
  return { phrase, terms };
}

async function occurs(db: DatabaseClient, term: string[]): Promise<boolean> {
  const [row] = await db.$queryRaw<{ found: boolean }[]>`
    SELECT EXISTS (
      SELECT FROM (${rankedRecipes({ phrase: "", terms: [term] })}) ranked
      JOIN recipe ON recipe.id = ranked.recipe_id
      WHERE ${IN_COLLECTION}) AS found`;
  return row?.found ?? false;
}

/** Low, because two swapped letters change most of a short word. `correctTerm` decides. */
const TRIGRAM_THRESHOLD = "0.2";

/** Words of the collection that share some groups of three letters with a word. */
function similarWords(db: DatabaseClient, word: string): Promise<string[]> {
  const isSimilar = (text: Prisma.Sql) => Prisma.sql`${word} <% search_words(${text})`;
  return inTransaction(db, async (tx) => {
    // The operator reads its limit from this setting, here only for this transaction.
    await tx.$queryRaw`
      SELECT set_config('pg_trgm.word_similarity_threshold', ${TRIGRAM_THRESHOLD}, true)`;
    const rows = await tx.$queryRaw<{ word: string }[]>`
      SELECT DISTINCT word FROM (
        SELECT search_words(recipe.name) AS words FROM recipe
        WHERE ${IN_COLLECTION} AND ${isSimilar(RECIPE_NAME)}
        UNION
        SELECT search_words(ingredient.text) FROM ingredient
        JOIN ingredient_group ON ingredient_group.id = ingredient.group_id
        JOIN recipe ON recipe.id = ingredient_group.recipe_id
        WHERE ${IN_COLLECTION} AND ${isSimilar(INGREDIENT)}
        UNION
        SELECT search_words(tag.name) FROM tag
        JOIN recipe_tag ON recipe_tag.tag_id = tag.id
        JOIN recipe ON recipe.id = recipe_tag.recipe_id
        WHERE ${IN_COLLECTION} AND ${isSimilar(TAG)}
      ) texts, regexp_split_to_table(btrim(words), ' ') AS word`;
    return rows.map((row) => row.word);
  });
}

// --- Suggestions ------------------------------------------------------------

export interface Suggestions {
  recipes: { id: string; name: string }[];
  /** Short names, such as "Sok jabłkowy". Searching for one finds its recipes. */
  ingredients: string[];
  tags: { id: string; name: string }[];
}

const SHOWN = { recipes: 4, ingredients: 4, tags: 3 };
/** Different texts read for the names of ingredients, the most frequent first. */
const INGREDIENT_TEXTS = 300;

/** What the user may mean while typing, each kind with its best few. */
export async function suggest(db: DatabaseClient, text: string): Promise<Suggestions> {
  const search = parseSearch(text);
  if (!search) return { recipes: [], ingredients: [], tags: [] };

  const found = await suggestExactly(db, search);
  if (Object.values(found).some((list: unknown[]) => list.length > 0)) return found;
  const corrected = await correctSearch(db, search);
  return corrected ? suggestExactly(db, corrected) : found;
}

async function suggestExactly(db: DatabaseClient, search: Search): Promise<Suggestions> {
  const beginsWithPhrase = (name: Prisma.Sql) =>
    wordsLike(name, `${search.phrase.trimEnd()}%`);
  const [recipes, texts, tags] = await Promise.all([
    db.$queryRaw<Suggestions["recipes"]>`
      SELECT id, name FROM recipe
      WHERE ${IN_COLLECTION} AND ${containsAll(RECIPE_NAME, search)}
      ORDER BY search_words(name) = ${search.phrase} DESC,
        ${beginsWithPhrase(RECIPE_NAME)} DESC, length(name), name COLLATE "pl-x-icu", id
      LIMIT ${SHOWN.recipes}`,
    db.$queryRaw<{ text: string; count: number }[]>`
      SELECT ingredient.text, count(*)::int AS count FROM ingredient
      JOIN ingredient_group ON ingredient_group.id = ingredient.group_id
      JOIN recipe ON recipe.id = ingredient_group.recipe_id
      WHERE ${IN_COLLECTION} AND ${containsAll(INGREDIENT, search)}
      GROUP BY ingredient.text ORDER BY count DESC, ingredient.text
      LIMIT ${INGREDIENT_TEXTS}`,
    db.$queryRaw<Suggestions["tags"]>`
      SELECT id, name FROM tag
      WHERE ${containsAll(TAG, search)} AND EXISTS (
        SELECT FROM recipe_tag JOIN recipe ON recipe.id = recipe_tag.recipe_id
        WHERE recipe_tag.tag_id = tag.id AND ${IN_COLLECTION})
      ORDER BY ${beginsWithPhrase(TAG)} DESC, name COLLATE "pl-x-icu"
      LIMIT ${SHOWN.tags}`,
  ]);
  return { recipes, ingredients: ingredientNames(texts, search), tags };
}

/** The names behind the texts: those that begin with the search, then the most frequent. */
function ingredientNames(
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
    .slice(0, SHOWN.ingredients)
    .map(({ name }) => name);
}
