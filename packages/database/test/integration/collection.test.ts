import { beforeEach, expect, it } from "vitest";
import {
  createRecipe,
  findRecipes,
  listCategories,
  listUsedCategoryIds,
  moveRecipeToTrash,
  type RecipeSelection,
  setFavourite,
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

it("contains published recipes only, the last edited first", async () => {
  await add("Sernik");
  await add("Bigos");
  await createRecipe(db.client, content({ name: "Szkic" }));
  await moveRecipeToTrash(db.client, (await add("Wyrzucony")).id);
  expect(await find()).toEqual(["Bigos", "Sernik"]);
});

it("sorts names by the Polish alphabet", async () => {
  for (const name of [
    "Żurek",
    "Zupa",
    "Łazanki",
    "Lody",
    "ćwikła",
    "Ciasto",
    "Mizeria",
  ]) {
    await add(name);
  }
  expect(await find({ order: "name" })).toEqual([
    "Ciasto",
    "ćwikła",
    "Lody",
    "Łazanki",
    "Mizeria",
    "Zupa",
    "Żurek",
  ]);
});

it("finds every word in the name or an ingredient, without accents and capitals", async () => {
  await add("Żurek na zakwasie", ["biała kiełbasa"]);
  await add("Bigos", ["kiełbasa", "kapusta 100%"]);
  expect(await find({ search: "ZUREK" })).toEqual(["Żurek na zakwasie"]);
  expect(await find({ search: "kielbasa" })).toHaveLength(2);
  expect(await find({ search: " kiełbasa  żur " })).toEqual(["Żurek na zakwasie"]);
  expect(await find({ search: "kiełbasa czekolada" })).toEqual([]);
  // These have a meaning in SQL, but not for the user.
  expect(await find({ search: "%" })).toEqual(["Bigos"]);
  expect(await find({ search: "_" })).toEqual([]);
  expect(await find({ search: "\\ '" })).toEqual([]);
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
  expect((await listUsedCategoryIds(db.client)).sort()).toEqual(
    [breakfast!.id, soups!.id, mains!.id].sort(),
  );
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
