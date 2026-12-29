import { randomUUID } from "node:crypto";
import { capitalizeName, normalizeName, type RecipeStatus } from "@przepisy/shared";
import { RecordNotFoundError } from "./errors";
import type { PrismaClient } from "./generated/client";
import type { Recipe } from "./recipes";
import { similarTo } from "./similar-recipes";
import type { Transaction } from "./transaction";

/*
 * Brings recipes back from a backup. Only new rows are written: no recipe, category or tag that is
 * there already changes in any way. Everything happens in one transaction, so a failure leaves
 * nothing behind.
 */

type Line = { id: string; text: string };

/** A recipe as a backup holds it. `Photo` says how its photographs are named. */
export type BackupRecipe<Photo> = {
  id: string;
  status: RecipeStatus;
  name: string | null;
  personalNotes: string | null;
  isFavourite: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  isInTrash: boolean;
  categories: string[];
  tags: string[];
  ingredientGroups: { id: string; name: string | null; ingredients: Line[] }[];
  steps: Line[];
  tips: Line[];
  dishPhoto: Photo | null;
  originalPhotos: Photo[];
};

type WithFile = { sha256: string };

/** What the user has written, and the files of the photographs. Dates and labels do not count. */
const contentKey = (recipe: {
  name: string | null;
  personalNotes: string | null;
  ingredientGroups: { name: string | null; ingredients: { text: string }[] }[];
  steps: { text: string }[];
  tips: { text: string }[];
  dishPhoto: WithFile | null;
  originalPhotos: WithFile[];
}) =>
  JSON.stringify([
    recipe.name && capitalizeName(recipe.name),
    recipe.personalNotes,
    recipe.ingredientGroups.map(({ name, ingredients }) => [
      name,
      ingredients.map(({ text }) => text),
    ]),
    recipe.steps.map(({ text }) => text),
    recipe.tips.map(({ text }) => text),
    recipe.dishPhoto?.sha256 ?? null,
    recipe.originalPhotos.map(({ sha256 }) => sha256),
  ]);

const comparable = (recipe: {
  name: string | null;
  ingredientGroups: { ingredients: { text: string }[] }[];
}) => ({
  name: recipe.name ?? "",
  ingredients: recipe.ingredientGroups.flatMap(({ ingredients }) =>
    ingredients.map(({ text }) => text),
  ),
});

/**
 * - `present`: the cookbook has exactly this recipe. One that waits in the trash there counts only
 *   if the backup has it in the trash as well, because the user may want it back.
 * - `similar`: the cookbook has another version of it, or one that looks alike.
 */
export type Comparison = "new" | "present" | "similar";

const COMPARED_AT_ONCE = 20;

/** Compares recipes of a backup with those in the cookbook, in the same order. */
export async function compareWithCookbook(
  cookbook: Recipe[],
  recipes: BackupRecipe<WithFile>[],
): Promise<Comparison[]> {
  const active = cookbook.filter(({ deletedAt }) => !deletedAt);
  const activeKeys = new Set(active.map(contentKey));
  const trashKeys = new Set(cookbook.filter((r) => r.deletedAt).map(contentKey));
  const activeIds = new Set(active.map(({ id }) => id));
  const isSimilar = similarTo(active.map(comparable));

  const result: Comparison[] = [];
  for (const [index, recipe] of recipes.entries()) {
    // Lets other requests in between.
    if (index % COMPARED_AT_ONCE === 0) await new Promise(setImmediate);
    const key = contentKey(recipe);
    if (activeKeys.has(key) || (recipe.isInTrash && trashKeys.has(key))) {
      result.push("present");
    } else if (activeIds.has(recipe.id) || isSimilar(comparable(recipe))) {
      result.push("similar");
    } else result.push("new");
  }
  return result;
}

/** A query takes a limited number of values. */
const ROWS_PER_QUERY = 1000;

async function inPortions<T>(rows: T[], work: (portion: T[]) => Promise<unknown>) {
  for (let start = 0; start < rows.length; start += ROWS_PER_QUERY) {
    await work(rows.slice(start, start + ROWS_PER_QUERY));
  }
}

/**
 * Returns a function that gives an id back if nobody has it, and a new one otherwise. So devices
 * recognize a recipe that they still know, and nothing collides.
 */
async function freeIds(
  wanted: string[],
  find: (ids: string[]) => Promise<{ id: string }[]>,
): Promise<(id: string) => string> {
  const taken = new Set<string>();
  await inPortions(wanted, async (ids) =>
    (await find(ids)).forEach(({ id }) => taken.add(id)),
  );
  return (id) => {
    const free = taken.has(id) ? randomUUID() : id;
    taken.add(free);
    return free;
  };
}

/** Creates the labels that are missing. Returns the id for each name. */
async function ensureLabels(
  names: string[],
  present: { id: string; normalizedName: string }[],
  create: (missing: { id: string; name: string; normalizedName: string }[]) => unknown,
): Promise<(name: string) => string> {
  const ids = new Map(present.map(({ id, normalizedName }) => [normalizedName, id]));
  const missing = [];
  for (const name of names) {
    const normalizedName = normalizeName(name);
    if (ids.has(normalizedName)) continue;
    const id = randomUUID();
    ids.set(normalizedName, id);
    missing.push({ id, name, normalizedName });
  }
  await create(missing);
  return (name) => ids.get(normalizeName(name))!;
}

const MINUTE_MS = 60_000;

/**
 * Adds these recipes, all or none. The photographs are given by the ids of images that exist.
 * `categories` and `tags` are all those of the backup, in their order, also unused ones.
 *
 * Dates, favourites and texts come back as they were. Recipes from the trash return to the trash,
 * where their 30 days start again: otherwise an old backup would lose them within the hour.
 */
export function restoreRecipes(
  db: PrismaClient,
  {
    recipes,
    categories,
    tags,
  }: { recipes: BackupRecipe<string>[]; categories: string[]; tags: string[] },
  now = new Date(),
): Promise<void> {
  return db.$transaction(
    async (tx) => {
      const categoryId = await ensureCategories(tx, [
        ...categories,
        ...recipes.flatMap((recipe) => recipe.categories),
      ]);
      const tagId = await ensureLabels(
        [...tags, ...recipes.flatMap((recipe) => recipe.tags)],
        await tx.tag.findMany(),
        (data) => tx.tag.createMany({ data }),
      );
      await keepImages(tx, recipes);

      const groups = recipes.flatMap((recipe) => recipe.ingredientGroups);
      const idsOf = (rows: { id: string }[]) => rows.map(({ id }) => id);
      const within = (ids: string[]) => ({
        where: { id: { in: ids } },
        select: { id: true },
      });
      const recipeId = await freeIds(idsOf(recipes), (ids) =>
        tx.recipe.findMany(within(ids)),
      );
      const groupId = await freeIds(idsOf(groups), (ids) =>
        tx.ingredientGroup.findMany(within(ids)),
      );
      const ingredientId = await freeIds(
        idsOf(groups.flatMap(({ ingredients }) => ingredients)),
        (ids) => tx.ingredient.findMany(within(ids)),
      );
      const stepId = await freeIds(idsOf(recipes.flatMap(({ steps }) => steps)), (ids) =>
        tx.preparationStep.findMany(within(ids)),
      );
      const tipId = await freeIds(idsOf(recipes.flatMap(({ tips }) => tips)), (ids) =>
        tx.recipeTip.findMany(within(ids)),
      );

      const placed = recipes.map((recipe) => ({ ...recipe, id: recipeId(recipe.id) }));
      const placedGroups = placed.flatMap(({ id, ingredientGroups }) =>
        ingredientGroups.map((group, position) => ({
          ...group,
          id: groupId(group.id),
          recipeId: id,
          position,
        })),
      );
      // A device may still have a copy of this recipe with any of the versions it had before. So
      // the new one is a number that no recipe can have reached by single changes.
      const newVersion = Math.floor(now.getTime() / MINUTE_MS);

      await inPortions(placed, (portion) =>
        tx.recipe.createMany({
          data: portion.map((recipe) => ({
            id: recipe.id,
            status: recipe.status,
            name: recipe.name && capitalizeName(recipe.name),
            personalNotes: recipe.personalNotes,
            isFavourite: recipe.isFavourite,
            version: Math.max(newVersion, recipe.version + 1),
            createdAt: recipe.createdAt,
            updatedAt: recipe.updatedAt,
            deletedAt: recipe.isInTrash ? now : null,
          })),
        }),
      );
      await inPortions(placedGroups, (portion) =>
        tx.ingredientGroup.createMany({
          data: portion.map(({ id, recipeId, position, name }) => ({
            id,
            recipeId,
            position,
            name,
          })),
        }),
      );
      await inPortions(
        placedGroups.flatMap(({ id, ingredients }) =>
          ingredients.map(({ id: lineId, text }, position) => ({
            id: ingredientId(lineId),
            groupId: id,
            position,
            text,
          })),
        ),
        (data) => tx.ingredient.createMany({ data }),
      );
      const linesOf = (kind: "steps" | "tips", free: (id: string) => string) =>
        placed.flatMap((recipe) =>
          recipe[kind].map(({ id, text }, position) => ({
            id: free(id),
            recipeId: recipe.id,
            position,
            text,
          })),
        );
      await inPortions(linesOf("steps", stepId), (data) =>
        tx.preparationStep.createMany({ data }),
      );
      await inPortions(linesOf("tips", tipId), (data) =>
        tx.recipeTip.createMany({ data }),
      );
      await inPortions(
        placed.flatMap(({ id, categories }) =>
          [...new Set(categories.map(categoryId))].map((categoryId) => ({
            recipeId: id,
            categoryId,
          })),
        ),
        (data) => tx.recipeCategory.createMany({ data }),
      );
      await inPortions(
        placed.flatMap(({ id, tags }) =>
          [...new Set(tags.map(tagId))].map((tagId) => ({ recipeId: id, tagId })),
        ),
        (data) => tx.recipeTag.createMany({ data }),
      );
      await inPortions(
        placed.flatMap(({ id, dishPhoto, originalPhotos }) => [
          ...(dishPhoto
            ? [{ recipeId: id, assetId: dishPhoto, role: "DISH" as const, position: 0 }]
            : []),
          ...[...new Set(originalPhotos)].map((assetId, position) => ({
            recipeId: id,
            assetId,
            role: "ORIGINAL" as const,
            position,
          })),
        ]),
        (data) => tx.recipeMedia.createMany({ data }),
      );
    },
    { timeout: 120_000 },
  );
}

async function ensureCategories(tx: Transaction, names: string[]) {
  const present = await tx.category.findMany();
  const end = Math.max(-1, ...present.map(({ position }) => position)) + 1;
  return ensureLabels(names, present, (missing) =>
    tx.category.createMany({
      data: missing.map((category, index) => ({ ...category, position: end + index })),
    }),
  );
}

/** Makes the images permanent, which until now were temporary. Fails if one is gone. */
async function keepImages(tx: Transaction, recipes: BackupRecipe<string>[]) {
  const ids = {
    DISH: new Set(recipes.flatMap(({ dishPhoto }) => dishPhoto ?? [])),
    ORIGINAL: new Set(recipes.flatMap(({ originalPhotos }) => originalPhotos)),
  };
  for (const role of ["DISH", "ORIGINAL"] as const) {
    await inPortions([...ids[role]], async (portion) => {
      const { count } = await tx.mediaAsset.updateMany({
        where: { id: { in: portion }, role },
        data: { expiresAt: null },
      });
      if (count !== portion.length) {
        throw new RecordNotFoundError("A restored image does not exist any more");
      }
    });
  }
}
