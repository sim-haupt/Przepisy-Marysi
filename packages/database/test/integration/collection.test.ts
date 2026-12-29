import { beforeEach, expect, it } from "vitest";
import {
  createRecipe,
  ensureTags,
  findRecipes,
  listCategories,
  moveRecipeToTrash,
  type RecipeSelection,
  setFavourite,
  updateRecipe,
} from "../../src";
import { content, useTestDatabase } from "./fixtures";

const db = useTestDatabase();

beforeEach(async () => {
  await db.client.recipe.deleteMany();
});

const add = (name: string, ingredients = ["sól"], categoryIds: string[] = []) =>
  createRecipe(
    db.client,
    content({ name, categoryIds, ingredientGroups: [{ name: null, ingredients }] }),
    "PUBLISHED",
  );

async function find(selection: Partial<RecipeSelection> = {}) {
  const { recipes, total } = await findRecipes(db.client, { limit: 24, ...selection });
  expect(total).toBeGreaterThanOrEqual(recipes.length);
  return recipes.map((recipe) => recipe.name);
}

it("contains published recipes only, the last added first", async () => {
  await add("Sernik");
  await add("Bigos");
  await createRecipe(db.client, content({ name: "Szkic" }));
  await moveRecipeToTrash(db.client, (await add("Wyrzucony")).id);
  expect(await find()).toEqual(["Bigos", "Sernik"]);
});

it("sorts by the date of adding, which an edit does not change", async () => {
  const first = await add("Sernik");
  await add("Bigos");
  await updateRecipe(db.client, first.id, 1, content({ name: "Sernik babci" }));
  expect(await find()).toEqual(["Bigos", "Sernik babci"]);
  expect(await find({ order: "oldest" })).toEqual(["Sernik babci", "Bigos"]);
});

it("sorts names by the Polish alphabet", async () => {
  for (const name of [
    "Żurek",
    "Zupa",
    "Łazanki",
    "Lody",
    "Ćwikła",
    "Ciasto",
    "Mizeria",
  ]) {
    await add(name);
  }
  const sorted = ["Ciasto", "Ćwikła", "Lody", "Łazanki", "Mizeria", "Zupa", "Żurek"];
  expect(await find({ order: "name" })).toEqual(sorted);
  expect(await find({ order: "name-reversed" })).toEqual(sorted.toReversed());
});

it("finds every word in the name or an ingredient, without accents and capitals", async () => {
  await add("Żurek na zakwasie", ["biała kiełbasa"]);
  await add("Bigos", ["kiełbasa", "kapusta 100%"]);
  expect(await find({ search: "ZUREK" })).toEqual(["Żurek na zakwasie"]);
  expect(await find({ search: "kielbasa" })).toHaveLength(2);
  expect(await find({ search: " kiełbasa  żur " })).toEqual(["Żurek na zakwasie"]);
  expect(await find({ search: "kiełbasa czekolada" })).toEqual([]);
  // These have a meaning in SQL, but not for the user, and are no words.
  for (const search of ["%", "_", "\\ '"]) expect(await find({ search })).toEqual([]);
});

it("joins filters of one kind with or, and different kinds with and", async () => {
  const [breakfast, soups] = await listCategories(db.client);
  const [easter, christmas] = await ensureTags(db.client, ["Wielkanoc", "Wigilia"]);
  const addWith = async (name: string, categoryIds: string[], tagIds: string[]) =>
    createRecipe(db.client, content({ name, categoryIds, tagIds }), "PUBLISHED");
  const sour = await addWith("Żurek", [soups!.id], [easter!]);
  await addWith("Barszcz", [soups!.id], [christmas!]);
  await addWith("Jajecznica", [breakfast!.id], [easter!]);
  await addWith("Rosół", [soups!.id], []);
  await setFavourite(db.client, sour.id, true);

  const findSorted = (selection: Partial<RecipeSelection>) =>
    find({ order: "name", ...selection });
  expect(await findSorted({ tagIds: [easter!] })).toEqual(["Jajecznica", "Żurek"]);
  expect(await findSorted({ tagIds: [easter!, christmas!] })).toHaveLength(3);
  const soupsOfHolidays = {
    categoryIds: [soups!.id],
    tagIds: [easter!, christmas!],
  };
  expect(await findSorted(soupsOfHolidays)).toEqual(["Barszcz", "Żurek"]);
  expect(await findSorted({ ...soupsOfHolidays, onlyFavourites: true })).toEqual([
    "Żurek",
  ]);
  expect(await findSorted({ ...soupsOfHolidays, search: "barszczu" })).toEqual([
    "Barszcz",
  ]);
});

it("narrows by categories and favourites", async () => {
  const [breakfast, soups, mains] = await listCategories(db.client);
  await add("Jajecznica", undefined, [breakfast!.id]);
  await add("Rosół", undefined, [mains!.id, soups!.id]);
  const plain = await add("Kluski");
  await setFavourite(db.client, plain.id, true);

  expect(await find({ categoryIds: [soups!.id] })).toEqual(["Rosół"]);
  expect(await find({ categoryIds: [soups!.id, breakfast!.id] })).toHaveLength(2);
  expect(await find({ onlyFavourites: true })).toEqual(["Kluski"]);
  expect(await find({ onlyFavourites: true, categoryIds: [soups!.id] })).toEqual([]);

  const { recipes } = await findRecipes(db.client, { search: "Rosół", limit: 1 });
  expect(recipes[0]!.categories.map(({ name }) => name)).toEqual([
    soups!.name,
    mains!.name,
  ]);
});

it("returns the collection in parts without gaps, also for equal names", async () => {
  for (let i = 0; i < 5; i++) await add("Sernik", [`${i} jajek`]);
  const ids = new Set<string>();
  for (const offset of [0, 2, 4, 6]) {
    const part = await findRecipes(db.client, { order: "name", offset, limit: 2 });
    expect(part.total).toBe(5);
    part.recipes.forEach(({ id }) => ids.add(id));
  }
  expect(ids.size).toBe(5);
});
