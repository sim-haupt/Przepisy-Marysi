import { beforeAll, expect, it } from "vitest";
import { findRecipes, type RecipeSelection, suggest } from "../../src";
import { useTestDatabase } from "./fixtures";
import { addManyRecipes } from "./many-recipes";

/*
 * The speed with far more recipes than one family has. The limits are generous, because
 * computers differ. They catch a search that reads everything several times, not a slow day.
 */

const RECIPES = 5_000;
const LIMIT_MS = 400;
const LIMIT_CORRECTED_MS = 1_000;

const db = useTestDatabase();
let labels: Awaited<ReturnType<typeof addManyRecipes>>;

beforeAll(async () => {
  labels = await addManyRecipes(db, RECIPES);
}, 120_000);

/** The middle of five runs, after one that fills the caches. */
async function measure(run: () => Promise<unknown>): Promise<number> {
  await run();
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    await run();
    times.push(performance.now() - start);
  }
  return times.sort((a, b) => a - b)[2]!;
}

it(`answers quickly with ${RECIPES} recipes`, async () => {
  const { total } = await findRecipes(db.client, { limit: 24 });
  expect(total).toBe(RECIPES);

  const find = (search: string, selection: Partial<RecipeSelection> = {}) => {
    const run = () => findRecipes(db.client, { search, limit: 24, ...selection });
    return { name: `find "${search}"`, limit: LIMIT_MS, run };
  };
  const suggestFor = (text: string) => ({
    name: `suggest "${text}"`,
    limit: LIMIT_MS,
    run: () => suggest(db.client, text),
  });
  const corrected = <T extends { limit: number }>(item: T) => ({
    ...item,
    limit: LIMIT_CORRECTED_MS,
  });

  const cases = [
    find(""),
    find("", { order: "name", offset: 4_800 }),
    find("sernik"),
    find("m"),
    find("maka"),
    find("jabłka"),
    find("kurczak ryz"),
    find("sernik babci z jabłkami mąka cukier jajka"),
    find("maka", {
      categoryIds: labels.categories.slice(0, 5).map(({ id }) => id),
      tagIds: labels.tags.slice(0, 3).map(({ id }) => id),
      order: "name",
    }),
    suggestFor("j"),
    suggestFor("jab"),
    suggestFor("maka"),
    corrected(find("sernk")),
    corrected(find("zruek kapósta")),
    corrected(find("qqqqqq")),
    corrected(suggestFor("sernk")),
  ];
  const slow: string[] = [];
  for (const { name, limit, run } of cases) {
    const time = await measure(run);
    process.stdout.write(`${time.toFixed(0).padStart(6)} ms  ${name}\n`);
    if (time > limit) slow.push(`${name}: ${time.toFixed(0)} ms`);
  }
  expect(slow).toEqual([]);
}, 120_000);
