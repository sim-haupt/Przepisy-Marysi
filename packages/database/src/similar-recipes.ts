import type { DatabaseClient } from "./transaction";

/*
 * Finds recipes that may be the same as a new one. The user decides, so this may suggest
 * too much rather than too little, but not every soup when a soup is added.
 */

type Comparable = { name: string; ingredients: string[] };

/** Units and words that say nothing about the ingredient itself, as `words` returns them. */
const FILLERS = new Set(
  (
    "g gr gram gramy gramow dag deko dkg kg kilo kilogram ml litr litra litry litrow " +
    "szklanka szklanki szklanek szkl lyzka lyzki lyzek lyzeczka lyzeczki lyzeczek " +
    "szczypta szczypty sztuka sztuki sztuk szt opakowanie opakowania opak kostka kostki " +
    "pol okolo ok lub albo oraz do na ze od po bez dla smaku troche kilka"
  ).split(" "),
);

/** Lower case, without accents, digits and punctuation: "Żurek, 2 l" gives "zurek", "l". */
function words(text: string): string[] {
  return text
    .toLocaleLowerCase("pl")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ł", "l")
    .split(/[^a-z]+/)
    .filter(Boolean);
}

/** The first letters, so that "cukier" and "cukru" count as one word. */
const stem = (word: string) => word.slice(0, word.length > 6 ? 5 : 3);

function stems(text: string): Set<string> {
  return new Set(
    words(text)
      .filter((word) => word.length > 1 && !FILLERS.has(word))
      .map(stem),
  );
}

/** From 0 for nothing in common to 1 for the same. */
function overlap(a: Set<string>, b: Set<string>): number {
  if (a.size + b.size === 0) return 0;
  const common = [...a].filter((item) => b.has(item)).length;
  return (2 * common) / (a.size + b.size);
}

const normalizedTitle = (name: string) => words(name).sort().join(" ");

/** What is compared of a recipe, prepared once for many comparisons. */
type Prepared = { title: string; name: Set<string>; ingredients: Set<string> };

const prepare = ({ name, ingredients }: Comparable): Prepared => ({
  title: normalizedTitle(name),
  name: stems(name),
  ingredients: stems(ingredients.join(" ")),
});

/** How alike two recipes are, or 0 when they are not worth showing. */
export const recipeSimilarity = (a: Comparable, b: Comparable): number =>
  similarity(prepare(a), prepare(b));

function similarity(a: Prepared, b: Prepared): number {
  const isSameTitle = a.title !== "" && a.title === b.title;
  const titles = isSameTitle ? 1 : overlap(a.name, b.name);
  const ingredients = overlap(a.ingredients, b.ingredients);
  // Many doughs share flour, eggs and milk, so a short list proves little by itself.
  const isLongList = Math.min(a.ingredients.size, b.ingredients.size) >= 5;

  const isSimilar =
    isSameTitle ||
    (titles >= 0.6 && ingredients >= 0.5) ||
    (isLongList && ingredients >= 0.85);
  return isSimilar ? titles + ingredients : 0;
}

/** Returns a function that tells whether a recipe resembles any of these. */
export function similarTo(others: Comparable[]): (recipe: Comparable) => boolean {
  const prepared = others.map(prepare);
  return (recipe) => {
    const mine = prepare(recipe);
    return prepared.some((other) => similarity(mine, other) > 0);
  };
}

const SHOWN = 3;

/** Published recipes outside the trash that may be the same as `recipe`, the closest first. */
export async function findSimilarRecipes(
  db: DatabaseClient,
  recipe: Comparable,
  { exceptId }: { exceptId?: string } = {},
): Promise<(Comparable & { id: string })[]> {
  // All recipes of one person are some hundreds of short texts, so no index is needed.
  const rows = await db.recipe.findMany({
    where: { status: "PUBLISHED", deletedAt: null, id: { not: exceptId } },
    select: {
      id: true,
      name: true,
      ingredientGroups: {
        orderBy: { position: "asc" },
        select: {
          ingredients: { orderBy: { position: "asc" }, select: { text: true } },
        },
      },
    },
  });
  return rows
    .map(({ id, name, ingredientGroups }) => {
      const other = {
        id,
        // Only drafts can lack a name.
        name: name ?? "",
        ingredients: ingredientGroups.flatMap((group) =>
          group.ingredients.map(({ text }) => text),
        ),
      };
      return { other, score: recipeSimilarity(recipe, other) };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, SHOWN)
    .map(({ other }) => other);
}
