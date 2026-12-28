import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createCategory,
  createRecipe,
  createTag,
  getRecipe,
  inTransaction,
  listRecipes,
  moveRecipeToTrash,
  publishRecipe,
  purgeTrash,
  recipeContent,
  RecipeIncompleteError,
  RecordNotFoundError,
  restoreRecipe,
  setFavourite,
  updateRecipe,
  VersionConflictError,
} from "../../src";
import { content, useTestDatabase } from "./fixtures";

const db = useTestDatabase();

describe("content", () => {
  it("returns every text in its order and exactly as written", async () => {
    const category = await createCategory(db.client, "Testowa");
    const tags = [
      await createTag(db.client, "żółty"),
      await createTag(db.client, "łatwy"),
      await createTag(db.client, "zimowy"),
    ];
    const written = content({
      name: "Tort testowy",
      personalNotes: "Mama dawała\nmniej cukru.",
      ingredientGroups: [
        { name: null, ingredients: ["szczypta soli", "2–3 jabłka", "cukier do smaku"] },
        { name: "Krem", ingredients: ["pół szklanki mleka", "300 g mąki  pszennej"] },
        { name: "Ciasto", ingredients: ["2–3 jabłka"] },
      ],
      steps: ["Piec 45 minut w 180°C.", "Odstawić na 1,5 godz.", "Ale nie dłużej!"],
      tips: ["Zimne masło.", "Ciepłe mleko."],
      categoryIds: [category.id],
      tagIds: tags.map((tag) => tag.id),
    });

    const { id } = await createRecipe(db.client, written);
    const recipe = await getRecipe(db.client, id);

    expect(recipeContent(recipe)).toEqual({
      ...written,
      tagIds: [tags[1]!.id, tags[2]!.id, tags[0]!.id],
    });
    expect(recipe.tags.map((tag) => tag.name)).toEqual(["łatwy", "zimowy", "żółty"]);
    expect(recipe).toMatchObject({
      status: "DRAFT",
      isFavourite: false,
      version: 1,
      deletedAt: null,
      dishPhoto: null,
      originalPhotos: [],
    });
  });

  it("replaces and reorders everything in one update", async () => {
    const created = await createRecipe(
      db.client,
      content({ steps: ["a", "b", "c"], tips: ["t"] }),
      "PUBLISHED",
    );
    const next = content({
      name: "Inna nazwa",
      steps: ["c", "a"],
      ingredientGroups: [
        { name: "Polewa", ingredients: ["czekolada"] },
        { name: null, ingredients: ["mąka"] },
      ],
    });
    const updated = await updateRecipe(db.client, created.id, 1, next);
    expect(recipeContent(updated)).toEqual(next);
    expect(updated).toMatchObject({ status: "PUBLISHED", version: 2 });
    expect(updated.createdAt).toEqual(created.createdAt);
    expect(updated.updatedAt.getTime()).toBeGreaterThan(created.updatedAt.getTime());
  });

  it("allows two recipes with the same name", async () => {
    await createRecipe(db.client, content({ name: "Sernik testowy" }), "PUBLISHED");
    await createRecipe(db.client, content({ name: "Sernik testowy" }), "PUBLISHED");
  });

  it("reports an unknown category and saves nothing", async () => {
    const name = "Nie zapisze się";
    await expect(
      createRecipe(db.client, content({ name, categoryIds: [randomUUID()] })),
    ).rejects.toThrow(RecordNotFoundError);
    expect(await db.client.recipe.count({ where: { name } })).toBe(0);
  });
});

describe("publishing", () => {
  const empty = content({ name: null, ingredientGroups: [], steps: [] });

  it("accepts an empty draft and lists what it lacks when it is published", async () => {
    const draft = await createRecipe(db.client, empty);
    const error = await publishRecipe(db.client, draft.id, 1).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RecipeIncompleteError);
    expect((error as RecipeIncompleteError).issues.map(({ path }) => path)).toEqual(
      expect.arrayContaining(["name", "ingredientGroups", "steps"]),
    );
    expect(await getRecipe(db.client, draft.id)).toMatchObject({
      status: "DRAFT",
      version: 1,
    });
  });

  it("does not count a group without ingredients", async () => {
    const draft = content({ ingredientGroups: [{ name: "Krem", ingredients: [] }] });
    await expect(createRecipe(db.client, draft, "PUBLISHED")).rejects.toThrow(
      RecipeIncompleteError,
    );
  });

  it("publishes a draft once it is complete", async () => {
    const draft = await createRecipe(db.client, empty);
    const filled = await updateRecipe(db.client, draft.id, 1, content());
    const published = await publishRecipe(db.client, draft.id, filled.version);
    expect(published).toMatchObject({ status: "PUBLISHED", version: 3 });
  });

  it("does not let an update make a published recipe incomplete", async () => {
    const { id } = await createRecipe(db.client, content(), "PUBLISHED");
    await expect(updateRecipe(db.client, id, 1, content({ steps: [] }))).rejects.toThrow(
      RecipeIncompleteError,
    );
    expect(recipeContent(await getRecipe(db.client, id))).toEqual(content());
  });
});

describe("versions", () => {
  it("rejects a change based on an old version", async () => {
    const { id } = await createRecipe(db.client, content());
    await updateRecipe(db.client, id, 1, content({ name: "Pierwsza zmiana" }));
    await expect(
      updateRecipe(db.client, id, 1, content({ name: "Druga zmiana" })),
    ).rejects.toThrow(VersionConflictError);
    expect((await getRecipe(db.client, id)).name).toBe("Pierwsza zmiana");
  });

  it("lets only one of several simultaneous changes through", async () => {
    const { id } = await createRecipe(db.client, content());
    const results = await Promise.allSettled(
      ["A", "B", "C", "D"].map((name) =>
        updateRecipe(db.client, id, 1, content({ name })),
      ),
    );
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toBeInstanceOf(VersionConflictError);
      }
    }
    expect((await getRecipe(db.client, id)).version).toBe(2);
  });

  it("raises the version but not the modification date for a favourite", async () => {
    const before = await createRecipe(db.client, content());
    const after = await setFavourite(db.client, before.id, true);
    expect(after).toMatchObject({ isFavourite: true, version: 2 });
    expect(after.updatedAt).toEqual(before.updatedAt);
  });
});

describe("transactions", () => {
  it("undoes every step when a later one fails", async () => {
    const name = "Cofnięty";
    const { id } = await createRecipe(db.client, content({ name: "Przed" }));
    await expect(
      inTransaction(db.client, async (tx) => {
        await createRecipe(tx, content({ name }));
        await updateRecipe(tx, id, 1, content({ name }));
        throw new Error("later step failed");
      }),
    ).rejects.toThrow("later step failed");
    expect(await db.client.recipe.count({ where: { name } })).toBe(0);
    expect(await getRecipe(db.client, id)).toMatchObject({ name: "Przed", version: 1 });
  });
});

describe("trash", () => {
  it("hides a recipe, keeps all of it, and restores it", async () => {
    const written = content({ name: "Do kosza", tips: ["Porada."] });
    const { id } = await createRecipe(db.client, written, "PUBLISHED");
    const listed = async (inTrash: boolean) =>
      (await listRecipes(db.client, { inTrash })).some((recipe) => recipe.id === id);

    const trashed = await moveRecipeToTrash(db.client, id);
    expect(trashed.deletedAt).toBeInstanceOf(Date);
    expect(trashed.version).toBe(2);
    expect([await listed(false), await listed(true)]).toEqual([false, true]);
    await expect(updateRecipe(db.client, id, 2, content())).rejects.toThrow(
      RecordNotFoundError,
    );

    const restored = await restoreRecipe(db.client, id);
    expect(restored).toMatchObject({ deletedAt: null, version: 3, status: "PUBLISHED" });
    expect(recipeContent(restored)).toEqual(written);
    expect([await listed(false), await listed(true)]).toEqual([true, false]);
    await expect(restoreRecipe(db.client, id)).rejects.toThrow(RecordNotFoundError);
  });

  it("purges only recipes that were in the trash long enough", async () => {
    const make = async () => (await createRecipe(db.client, content(), "PUBLISHED")).id;
    const [active, recent, old] = [await make(), await make(), await make()];
    await moveRecipeToTrash(db.client, recent);
    await moveRecipeToTrash(db.client, old);
    await db.client.recipe.update({
      where: { id: old },
      data: { deletedAt: new Date("2026-01-01") },
    });

    expect(await purgeTrash(db.client, new Date("2026-02-01"))).toBe(1);

    await getRecipe(db.client, active);
    await getRecipe(db.client, recent);
    await expect(getRecipe(db.client, old)).rejects.toThrow(RecordNotFoundError);
    expect(await db.client.preparationStep.count({ where: { recipeId: old } })).toBe(0);
  });
});
