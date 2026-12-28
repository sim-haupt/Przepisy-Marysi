import { normalizeName } from "@przepisy/shared";
import { DuplicateNameError, isUniqueViolation, RecordNotFoundError } from "./errors";
import type { Category, Prisma, Tag } from "./generated/client";
import { type DatabaseClient, inTransaction, type Transaction } from "./transaction";

/*
 * Categories and tags. Names are expected as categoryNameSchema and tagNameSchema return
 * them. Deleting removes the links to recipes and never a recipe.
 */

/** All categories, with the number of their published recipes outside the trash. */
export async function listCategories(
  db: DatabaseClient,
): Promise<(Category & { recipeCount: number })[]> {
  const inCollection = { recipe: { status: "PUBLISHED", deletedAt: null } } as const;
  const rows = await db.category.findMany({
    orderBy: [{ position: "asc" }, { id: "asc" }],
    include: { _count: { select: { recipes: { where: inCollection } } } },
  });
  return rows.map(({ _count, ...category }) => ({
    ...category,
    recipeCount: _count.recipes,
  }));
}

export function createCategory(db: DatabaseClient, name: string): Promise<Category> {
  return inTransaction(db, async (tx) => {
    const { _max } = await tx.category.aggregate({ _max: { position: true } });
    return uniqueName(name, (names) =>
      tx.category.create({ data: { ...names, position: (_max.position ?? -1) + 1 } }),
    );
  });
}

export function renameCategory(
  db: DatabaseClient,
  id: string,
  name: string,
): Promise<Category> {
  return inTransaction(db, async (tx) => {
    if (!(await tx.category.findUnique({ where: { id } }))) {
      throw new RecordNotFoundError(`Category ${id} does not exist`);
    }
    await raiseVersions(tx, { categories: { some: { categoryId: id } } });
    return uniqueName(name, (data) => tx.category.update({ where: { id }, data }));
  });
}

export function deleteCategory(db: DatabaseClient, id: string): Promise<void> {
  return inTransaction(db, async (tx) => {
    await raiseVersions(tx, { categories: { some: { categoryId: id } } });
    const { count } = await tx.category.deleteMany({ where: { id } });
    if (count === 0) throw new RecordNotFoundError(`Category ${id} does not exist`);
  });
}

export async function listTags(db: DatabaseClient): Promise<Tag[]> {
  const tags = await db.tag.findMany();
  // Sorted here, because the alphabet of the database depends on where it was created.
  return tags.sort((a, b) => a.name.localeCompare(b.name, "pl"));
}

export function createTag(db: DatabaseClient, name: string): Promise<Tag> {
  return uniqueName(name, (data) => db.tag.create({ data }));
}

/** Returns the ids of the tags with these names, and creates those that do not exist. */
export async function ensureTags(db: DatabaseClient, names: string[]): Promise<string[]> {
  const byNormalizedName = new Map(names.map((name) => [normalizeName(name), name]));
  await db.tag.createMany({
    data: [...byNormalizedName].map(([normalizedName, name]) => ({
      name,
      normalizedName,
    })),
    skipDuplicates: true,
  });
  const tags = await db.tag.findMany({
    where: { normalizedName: { in: [...byNormalizedName.keys()] } },
    select: { id: true },
  });
  return tags.map(({ id }) => id);
}

export function renameTag(db: DatabaseClient, id: string, name: string): Promise<Tag> {
  return inTransaction(db, async (tx) => {
    if (!(await tx.tag.findUnique({ where: { id } }))) {
      throw new RecordNotFoundError(`Tag ${id} does not exist`);
    }
    await raiseVersions(tx, { tags: { some: { tagId: id } } });
    return uniqueName(name, (data) => tx.tag.update({ where: { id }, data }));
  });
}

export function deleteTag(db: DatabaseClient, id: string): Promise<void> {
  return inTransaction(db, async (tx) => {
    await raiseVersions(tx, { tags: { some: { tagId: id } } });
    const { count } = await tx.tag.deleteMany({ where: { id } });
    if (count === 0) throw new RecordNotFoundError(`Tag ${id} does not exist`);
  });
}

/**
 * Tells devices with an offline copy that these recipes look different now. The user did
 * not edit the recipes, so their modification date stays.
 */
async function raiseVersions(tx: Transaction, where: Prisma.RecipeWhereInput) {
  await tx.recipe.updateMany({ where, data: { version: { increment: 1 } } });
}

async function uniqueName<T>(
  name: string,
  save: (names: { name: string; normalizedName: string }) => Promise<T>,
): Promise<T> {
  try {
    return await save({ name, normalizedName: normalizeName(name) });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    throw new DuplicateNameError(`The name "${name}" is taken`, { cause: error });
  }
}
