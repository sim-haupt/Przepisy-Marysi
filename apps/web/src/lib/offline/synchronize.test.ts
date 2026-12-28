import "fake-indexeddb/auto";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ALL_RECIPES } from "../recipes";
import { copyOfRecipe, copyOfRecipes, hasCopy } from "./collection-copy";
import { emptyCopy, readCopy } from "./copy-database";
import { compareWithCopy, forgetCopy, synchronize, useSyncStatus } from "./synchronize";
import { stubCaches, TestCookbook, testPhoto, testRecipe } from "./test-cookbook";

let cookbook: TestCookbook;
beforeEach(() => {
  cookbook = new TestCookbook();
  cookbook.recipes = [testRecipe(1), testRecipe(2), testRecipe(3)];
});
afterEach(async () => {
  vi.restoreAllMocks();
  await forgetCopy();
});

const names = async () =>
  (await copyOfRecipes(ALL_RECIPES, 0))?.recipes.map(({ name }) => name);
const status = () => renderHook(useSyncStatus).result.current;

it("loads new and different versions, and removes what the cookbook does not have", () => {
  const copied = [
    { id: "same", version: 2 },
    { id: "newer", version: 1 },
    { id: "older", version: 9 },
    { id: "deleted", version: 1 },
  ];
  const now = [
    { id: "same", version: 2 },
    { id: "newer", version: 2 },
    // The database was restored from a backup.
    { id: "older", version: 3 },
    { id: "new", version: 1 },
  ];
  expect(compareWithCopy(now, copied)).toEqual({
    load: ["newer", "older", "new"],
    remove: ["deleted"],
  });
});

it("copies the whole collection first, and then only what has changed", async () => {
  expect(await hasCopy()).toBe(false);
  await act(synchronize);
  expect(await names()).toEqual(["Przepis 3", "Przepis 2", "Przepis 1"]);
  expect(status()).toMatchObject({ recipes: { kept: 3, total: 3 }, problem: null });
  expect(status().syncedAt).not.toBeNull();

  cookbook.asked = [];
  expect(await act(synchronize)).toBe(false);
  expect(cookbook.asked).toEqual(["GET /offline-copy"]);

  cookbook.recipes = [
    testRecipe(1, { version: 2, name: "Sernik" }),
    testRecipe(3),
    testRecipe(4),
  ];
  expect(await act(synchronize)).toBe(true);
  expect(await names()).toEqual(["Przepis 4", "Przepis 3", "Sernik"]);
  expect(await copyOfRecipe(testRecipe(2).id)).toBeNull();
});

it("keeps the copy and goes on later when the connection is lost halfway", async () => {
  cookbook.recipes = Array.from({ length: 45 }, (_, index) => testRecipe(index + 1));
  let requests = 0;
  cookbook.intercept = (path) => {
    if (path === "/offline-copy/recipes" && ++requests === 2) {
      cookbook.isReachable = false;
      throw new TypeError("Failed to fetch");
    }
    return undefined;
  };
  await act(synchronize);
  expect((await readCopy()).recipes).toHaveLength(40);
  expect(status()).toMatchObject({ recipes: { kept: 40, total: 45 }, syncedAt: null });

  cookbook.isReachable = true;
  cookbook.asked = [];
  await act(synchronize);
  expect((await readCopy()).recipes).toHaveLength(45);
  expect(cookbook.asked.filter((path) => path.endsWith("/recipes"))).toHaveLength(1);
});

it("keeps one medium size of each photograph, and drops what is not used any more", async () => {
  const photos = stubCaches();
  const [dish, original] = [testPhoto(51, "DISH"), testPhoto(52, "ORIGINAL")];
  cookbook.recipes = [testRecipe(1, { dishPhoto: dish, originalPhotos: [original] })];
  await act(synchronize);
  expect([...photos.keys()]).toEqual([
    `/api/photos/${dish.id}?image=960`,
    `/api/photos/${original.id}?image=480`,
  ]);
  cookbook.recipes = [testRecipe(1, { version: 2, originalPhotos: [original] })];
  await act(synchronize);
  expect([...photos.keys()]).toEqual([`/api/photos/${original.id}?image=480`]);
});

it("prefers dishes to originals when the storage is full, and never loses texts", async () => {
  const photos = stubCaches(2);
  cookbook.recipes = [1, 2, 3].map((number) =>
    testRecipe(number, {
      dishPhoto: number < 3 ? testPhoto(50 + number, "DISH") : null,
      originalPhotos: [testPhoto(60 + number, "ORIGINAL")],
    }),
  );
  await act(synchronize);
  expect([...photos.keys()].every((key) => key.endsWith("=960"))).toBe(true);
  expect(status()).toMatchObject({
    recipes: { kept: 3, total: 3 },
    photos: { kept: 2, total: 5 },
    problem: "photos-full",
  });
});

it("gives up photographs for texts, and says when even the texts have no room", async () => {
  const photos = stubCaches();
  cookbook.recipes = [testRecipe(1, { dishPhoto: testPhoto(51, "DISH") })];
  await act(synchronize);
  expect(photos.size).toBe(1);

  const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  cookbook.recipes = [...cookbook.recipes, testRecipe(2)];
  await act(synchronize);
  expect(photos.size).toBe(0);
  expect(status().problem).toBe("full");
  put.mockRestore();
  expect(await names()).toEqual(["Przepis 1"]);

  await act(synchronize);
  expect(status().problem).toBeNull();
  expect(await names()).toEqual(["Przepis 2", "Przepis 1"]);
});

it("reports ended access, and forgets everything", async () => {
  const photos = stubCaches();
  cookbook.recipes = [testRecipe(1, { dishPhoto: testPhoto(51, "DISH") })];
  await act(synchronize);
  cookbook.isAuthorized = false;
  await expect(act(synchronize)).rejects.toMatchObject({ code: "DEVICE_NOT_AUTHORIZED" });
  await act(forgetCopy);
  expect(photos.size).toBe(0);
  expect(await readCopy()).toEqual({ recipes: [], state: null });
  expect(await hasCopy()).toBe(false);
});

it("does not write anything after access has ended during a run", async () => {
  cookbook.intercept = (path) => {
    if (path === "/offline-copy/recipes") void forgetCopy();
    return undefined;
  };
  await act(synchronize);
  await emptyCopy();
  expect((await readCopy()).recipes).toEqual([]);
});
