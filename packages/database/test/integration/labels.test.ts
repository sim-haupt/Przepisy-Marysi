import { describe, expect, it } from "vitest";
import {
  createCategory,
  createRecipe,
  createTag,
  deleteCategory,
  deleteTag,
  DuplicateNameError,
  getRecipe,
  listCategories,
  listTags,
  moveRecipeToTrash,
  RecordNotFoundError,
  renameCategory,
  renameTag,
} from "../../src";
import { content, useTestDatabase } from "./fixtures";

const db = useTestDatabase();

describe("names", () => {
  it("rejects a category that differs only in capitals or spaces", async () => {
    await expect(createCategory(db.client, "ŚNIADANIA")).rejects.toThrow(
      DuplicateNameError,
    );
    const [first] = await listCategories(db.client);
    await expect(renameCategory(db.client, first!.id, "zupy")).rejects.toThrow(
      DuplicateNameError,
    );
  });

  it("does the same for tags, but treats accents as different letters", async () => {
    const tag = await createTag(db.client, "Sąd");
    await expect(createTag(db.client, "sąd")).rejects.toThrow(DuplicateNameError);
    await createTag(db.client, "sad");
    // Changing only the capitals of its own name is fine.
    expect((await renameTag(db.client, tag.id, "SĄD")).name).toBe("SĄD");
  });

  it("puts a new category last and sorts tags by the Polish alphabet", async () => {
    await createCategory(db.client, "Na święta");
    expect((await listCategories(db.client)).at(-1)?.name).toBe("Na święta");

    for (const name of ["żur", "lato", "łatwe", "zima"]) await createTag(db.client, name);
    const names = (await listTags(db.client)).map((tag) => tag.name);
    expect(names.filter((name) => !/^s/i.test(name))).toEqual([
      "lato",
      "łatwe",
      "zima",
      "żur",
    ]);
  });
});

it("counts the recipes that the user can find in a category", async () => {
  const [, , , first, second] = await listCategories(db.client);
  const counts = async () => {
    const categories = await listCategories(db.client);
    return [first, second].map(
      (wanted) => categories.find(({ id }) => id === wanted!.id)!.recipeCount,
    );
  };
  expect(await counts()).toEqual([0, 0]);

  const both = content({ categoryIds: [first!.id, second!.id] });
  const trashed = await createRecipe(db.client, both, "PUBLISHED");
  await createRecipe(db.client, content({ categoryIds: [first!.id] }), "PUBLISHED");
  await createRecipe(db.client, both, "DRAFT");
  expect(await counts()).toEqual([2, 1]);
  await moveRecipeToTrash(db.client, trashed.id);
  expect(await counts()).toEqual([1, 0]);
});

describe("deleting", () => {
  it("removes a category and a tag from recipes and keeps the recipes", async () => {
    const [kept, removed] = await listCategories(db.client);
    const tag = await createTag(db.client, "do usunięcia");
    const written = content({
      categoryIds: [kept!.id, removed!.id],
      tagIds: [tag.id],
    });
    const before = await createRecipe(db.client, written, "PUBLISHED");
    const unrelated = await createRecipe(db.client, content(), "PUBLISHED");

    await deleteCategory(db.client, removed!.id);
    await deleteTag(db.client, tag.id);

    const after = await getRecipe(db.client, before.id);
    expect(after.categories.map(({ id }) => id)).toEqual([kept!.id]);
    expect(after.tags).toEqual([]);
    expect(after.steps).toEqual(before.steps);
    // Offline copies must notice, but the user did not edit the recipe.
    expect(after.version).toBe(3);
    expect(after.updatedAt).toEqual(before.updatedAt);
    expect((await getRecipe(db.client, unrelated.id)).version).toBe(1);

    await expect(deleteCategory(db.client, removed!.id)).rejects.toThrow(
      RecordNotFoundError,
    );
  });
});
