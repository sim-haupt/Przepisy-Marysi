import {
  type CollectionSelection,
  indexCollection,
  RECIPES_PER_PAGE,
  recipeOrderSchema,
  searchCollection,
  type SearchIndex,
  suggestFrom,
} from "@przepisy/shared";
import { beforeAll, describe, expect, it } from "vitest";
import {
  findRecipes,
  getCollectionRecipes,
  listRecipes,
  moveRecipeToTrash,
  suggest,
} from "../../src";
import { useTestDatabase } from "./fixtures";
import { addManyRecipes } from "./many-recipes";

/*
 * A device without a connection searches its own copy. It has to find the same recipes in the
 * same order as PostgreSQL.
 */

const db = useTestDatabase();
let index: SearchIndex;

beforeAll(async () => {
  await addManyRecipes(db, 400);
  const [trashed] = await listRecipes(db.client);
  await moveRecipeToTrash(db.client, trashed!.id);

  const ids = (await listRecipes(db.client, { status: "PUBLISHED" })).map(({ id }) => id);
  const recipes = await getCollectionRecipes(db.client, ids);
  index = indexCollection(
    recipes.map((recipe) => ({
      id: recipe.id,
      name: recipe.name!,
      createdAt: recipe.createdAt.toISOString(),
      isFavourite: recipe.isFavourite,
      categoryIds: recipe.categories.map(({ id }) => id),
      tags: recipe.tags,
      ingredients: recipe.ingredientGroups.flatMap(({ ingredients }) =>
        ingredients.map(({ text }) => text),
      ),
    })),
  );
}, 60_000);

const ALL: CollectionSelection = {
  search: "",
  categoryIds: [],
  tagIds: [],
  onlyFavourites: false,
  order: "newest",
};

async function expectSame(changes: Partial<CollectionSelection>) {
  const selection = { ...ALL, ...changes };
  const offline = searchCollection(index, selection);
  const { recipes, total } = await findRecipes(db.client, {
    ...selection,
    limit: RECIPES_PER_PAGE * 2,
  });
  const what = JSON.stringify(changes);
  expect(offline.length, what).toBe(total);
  expect(offline.slice(0, RECIPES_PER_PAGE * 2), what).toEqual(
    recipes.map(({ id }) => id),
  );
  return total;
}

const SEARCHES = [
  "sernik",
  "Sernik domowy",
  "zupa z dynią",
  "jab",
  "jabłka",
  "jabłkowe",
  "mąka cukier",
  "mak",
  "maku",
  "ml",
  "śmietana",
  "kasza grzyby",
  "pierogi",
  "szarltk",
  "golompki",
  "jabko",
  "sernk cukier",
  "wielkanoc",
  "babci",
  "erni",
  "300 g mąki",
  "xyzxyzxyz",
  "?!",
  "z",
];

describe("a device without a connection", () => {
  it("shows the collection in the same orders", async () => {
    for (const order of recipeOrderSchema.options) {
      expect(await expectSame({ order })).toBeGreaterThan(300);
    }
  });

  it("finds the same recipes in the same order", async () => {
    let found = 0;
    for (const search of SEARCHES) {
      for (const order of ["newest", "name"] as const) {
        found += await expectSame({ search, order });
      }
    }
    expect(found).toBeGreaterThan(1000);
  });

  it("filters in the same way", async () => {
    const { categoryIds } = index.find(
      ({ recipe }) => recipe.categoryIds.length > 0,
    )!.recipe;
    const tags = index.flatMap(({ recipe }) => recipe.tags.map(({ id }) => id));
    const tagIds = [...new Set(tags)].slice(0, 2);
    expect(await expectSame({ onlyFavourites: true })).toBeGreaterThan(0);
    expect(await expectSame({ categoryIds })).toBeGreaterThan(0);
    expect(await expectSame({ tagIds })).toBeGreaterThan(0);
    await expectSame({ categoryIds, tagIds });
    await expectSame({ tagIds, onlyFavourites: true, search: "cukier", order: "name" });
  });

  it("suggests the same", async () => {
    for (const text of SEARCHES) {
      expect(suggestFrom(index, text), text).toEqual(await suggest(db.client, text));
    }
  });
});
