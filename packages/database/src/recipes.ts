import { isDeepStrictEqual } from "node:util";
import {
  capitalizeName,
  parseSearch,
  publishedRecipeSchema,
  type PhotoRole,
  type RecipeContent,
  type RecipeOrder,
  type RecipeStatus,
  type Search,
  toErrorIssues,
} from "@przepisy/shared";
import {
  isForeignKeyViolation,
  RecipeIncompleteError,
  RecordNotFoundError,
  VersionConflictError,
} from "./errors";
import { Prisma, type PrismaClient } from "./generated/client";
import { listTags } from "./labels";
import { correctSearch, IN_COLLECTION, rankedRecipes } from "./search";
import { type DatabaseClient, inTransaction, type Transaction } from "./transaction";

const byPosition = { orderBy: { position: "asc" } } as const;

const recipeInclude = {
  ingredientGroups: { ...byPosition, include: { ingredients: byPosition } },
  steps: byPosition,
  tips: byPosition,
  categories: { include: { category: true }, orderBy: { category: { position: "asc" } } },
  tags: { include: { tag: true } },
  media: { ...byPosition, include: { asset: { include: { variants: true } } } },
} satisfies Prisma.RecipeInclude;

type RecipeRow = Prisma.RecipeGetPayload<{ include: typeof recipeInclude }>;

/** A text, with the id it had before if it is to keep it. */
type Line = string | { id?: string; text: string };

/** `RecipeContent`, in which groups, ingredients and steps can also carry their ids. */
export type RecipeChange = Omit<RecipeContent, "ingredientGroups" | "steps"> & {
  ingredientGroups: { id?: string; name: string | null; ingredients: Line[] }[];
  steps: Line[];
  /** The photographs in their order. Left out, they stay as they are. */
  photos?: RecipePhotos;
};

export type RecipePhotos = { dishPhotoId: string | null; originalPhotoIds: string[] };

export type Recipe = ReturnType<typeof toRecipe>;

/**
 * Everything that a backup contains, as it was at one moment. Also drafts and the trash, the
 * oldest recipe first.
 */
export function readCookbook(db: PrismaClient) {
  return db.$transaction(
    async (tx) => ({
      recipes: (
        await tx.recipe.findMany({
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          include: recipeInclude,
        })
      ).map(toRecipe),
      categories: await tx.category.findMany({
        orderBy: [{ position: "asc" }, { id: "asc" }],
      }),
      tags: await listTags(tx),
    }),
    { isolationLevel: "RepeatableRead", timeout: 60_000 },
  );
}

export type Cookbook = Awaited<ReturnType<typeof readCookbook>>;

function toRecipe({ media, categories, tags, ...recipe }: RecipeRow) {
  const photos = (role: PhotoRole) =>
    media.filter((item) => item.role === role).map((item) => item.asset);
  return {
    ...recipe,
    categories: categories.map((link) => link.category),
    // Sorted here, as in listTags.
    tags: tags.map((link) => link.tag).sort((a, b) => a.name.localeCompare(b.name, "pl")),
    dishPhoto: photos("DISH")[0] ?? null,
    originalPhotos: photos("ORIGINAL"),
  };
}

/** The part of a recipe that the user writes, as `updateRecipe` accepts it. */
export function recipeContent(recipe: Recipe): RecipeContent {
  return {
    name: recipe.name,
    personalNotes: recipe.personalNotes,
    ingredientGroups: recipe.ingredientGroups.map((group) => ({
      name: group.name,
      ingredients: group.ingredients.map((ingredient) => ingredient.text),
    })),
    steps: recipe.steps.map((step) => step.text),
    tips: recipe.tips.map((tip) => tip.text),
    categoryIds: recipe.categories.map((category) => category.id),
    tagIds: recipe.tags.map((tag) => tag.id),
  };
}

const recipePhotos = (recipe: Recipe): RecipePhotos => ({
  dishPhotoId: recipe.dishPhoto?.id ?? null,
  originalPhotoIds: recipe.originalPhotos.map((photo) => photo.id),
});

/** Returns a recipe, also when it is in the trash. `deletedAt` tells which. */
export async function getRecipe(db: DatabaseClient, id: string): Promise<Recipe> {
  const recipe = await db.recipe.findUnique({ where: { id }, include: recipeInclude });
  if (!recipe) throw new RecordNotFoundError(`Recipe ${id} does not exist`);
  return toRecipe(recipe);
}

/** Published recipes outside the trash. Ids that are not among them are left out. */
export async function getCollectionRecipes(
  db: DatabaseClient,
  ids: string[],
): Promise<Recipe[]> {
  const recipes = await db.recipe.findMany({
    where: { id: { in: ids }, status: "PUBLISHED", deletedAt: null },
    include: recipeInclude,
  });
  return recipes.map(toRecipe);
}

/** Lists recipes without their text, newest edit first. */
export function listRecipes(
  db: DatabaseClient,
  { status, inTrash = false }: { status?: RecipeStatus; inTrash?: boolean } = {},
) {
  return db.recipe.findMany({
    where: { status, deletedAt: inTrash ? { not: null } : null },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
}

export interface RecipeSelection {
  /** Every word has to occur in the name, an ingredient or a tag, in any order. */
  search?: string;
  /** Recipes in any of these categories. Empty for all recipes. */
  categoryIds?: string[];
  /** Recipes with any of these tags. Empty for all recipes. */
  tagIds?: string[];
  onlyFavourites?: boolean;
  order?: RecipeOrder;
  offset?: number;
  limit: number;
}

// The collation is named, because the default one depends on the server.
const ORDERS: Record<RecipeOrder, Prisma.Sql> = {
  newest: Prisma.sql`created_at DESC, id DESC`,
  oldest: Prisma.sql`created_at, id`,
  name: Prisma.sql`name COLLATE "pl-x-icu", id`,
  "name-reversed": Prisma.sql`name COLLATE "pl-x-icu" DESC, id DESC`,
};

/**
 * One part of the recipe collection: published recipes outside the trash, with what a list
 * shows of them. `total` counts all matching recipes. A search puts the best matches first,
 * and `order` decides among equally good ones.
 */
export async function findRecipes(db: DatabaseClient, selection: RecipeSelection) {
  const search = parseSearch(selection.search ?? "");
  // Something like "?!" is a search too, but no recipe can match it.
  if (!search && selection.search?.trim()) return { recipes: [], total: 0 };
  let found = await selectRecipes(db, selection, search);
  if (search && found.total === 0) {
    const corrected = await correctSearch(db, search);
    if (corrected) found = await selectRecipes(db, selection, corrected);
  }

  const rows = await db.recipe.findMany({
    where: { id: { in: found.ids } },
    include: {
      categories: recipeInclude.categories,
      media: { ...recipeInclude.media, where: { role: "DISH" } },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const recipes = found.ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const { media, categories, ...recipe } = row;
    return {
      ...recipe,
      categories: categories.map((link) => link.category),
      dishPhoto: media[0]?.asset ?? null,
    };
  });
  return { recipes, total: found.total };
}

async function selectRecipes(
  db: DatabaseClient,
  {
    categoryIds = [],
    tagIds = [],
    onlyFavourites = false,
    order = "newest",
    offset = 0,
    limit,
  }: RecipeSelection,
  search: Search | null,
): Promise<{ ids: string[]; total: number }> {
  const conditions = [IN_COLLECTION];
  if (onlyFavourites) conditions.push(Prisma.sql`recipe.is_favourite`);
  if (categoryIds.length > 0) {
    conditions.push(Prisma.sql`EXISTS (
      SELECT FROM recipe_category link
      WHERE link.recipe_id = recipe.id AND link.category_id = ANY(${categoryIds}::uuid[]))`);
  }
  if (tagIds.length > 0) {
    conditions.push(Prisma.sql`EXISTS (
      SELECT FROM recipe_tag link
      WHERE link.recipe_id = recipe.id AND link.tag_id = ANY(${tagIds}::uuid[]))`);
  }
  const ranked = search
    ? Prisma.sql`JOIN (${rankedRecipes(search)}) ranked ON ranked.recipe_id = recipe.id`
    : Prisma.empty;
  const rank = search ? Prisma.sql`ranked.rank` : Prisma.sql`0`;

  const [found] = await db.$queryRaw<{ ids: string[]; total: number }[]>`
    WITH selected AS MATERIALIZED (
      SELECT recipe.id, recipe.name, recipe.created_at, ${rank} AS rank
      FROM recipe ${ranked}
      WHERE ${Prisma.join(conditions, " AND ")})
    SELECT
      (SELECT count(*)::int FROM selected) AS total,
      ARRAY(
        SELECT id::text FROM selected
        ORDER BY rank, ${ORDERS[order]} LIMIT ${limit} OFFSET ${offset}) AS ids`;
  return found ?? { ids: [], total: 0 };
}

export async function createRecipe(
  db: DatabaseClient,
  content: RecipeChange,
  status: RecipeStatus = "DRAFT",
  newId?: string,
): Promise<Recipe> {
  if (status === "PUBLISHED") assertComplete(content);
  return inTransaction(db, async (tx) => {
    const { id } = await tx.recipe.create({
      data: {
        id: newId,
        status,
        name: savedName(content),
        personalNotes: content.personalNotes,
      },
    });
    await writeContent(tx, id, content);
    return getRecipe(tx, id);
  });
}

/**
 * Publishes a new recipe under an id chosen by the caller, once. A repeated call returns the
 * recipe that the first one saved. If the user has changed the text in between, because the
 * first answer got lost, the recipe gets the new text. A recipe that was moved to the trash in
 * between stays there.
 */
export function publishNewRecipe(
  db: DatabaseClient,
  id: string,
  content: RecipeChange,
): Promise<Recipe> {
  return inTransaction(db, async (tx) => {
    // A second call waits here until the first one has finished.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))::text`;
    if (!(await tx.recipe.findUnique({ where: { id } }))) {
      return createRecipe(tx, content, "PUBLISHED", id);
    }
    const saved = await getRecipe(tx, id);
    if (saved.deletedAt) throw new RecordNotFoundError(`Recipe ${id} is in the trash`);
    const isSame =
      isDeepStrictEqual(
        comparable(recipeContent(saved)),
        comparable(textOnly(content)),
      ) &&
      (!content.photos || isDeepStrictEqual(recipePhotos(saved), content.photos));
    // Version 1 means that nobody has worked on the saved recipe since.
    return isSame ? saved : updateRecipe(tx, id, 1, content);
  });
}

/**
 * Replaces everything the user wrote, and the photographs if `photos` names them.
 * A published recipe stays published and must stay complete. Groups, ingredients and steps
 * keep an id that already belongs to this recipe. All others get a new one.
 */
export function updateRecipe(
  db: DatabaseClient,
  id: string,
  expectedVersion: number,
  content: RecipeChange,
): Promise<Recipe> {
  return inTransaction(db, async (tx) => {
    await startChange(tx, id, expectedVersion);
    const { status } = await tx.recipe.findUniqueOrThrow({ where: { id } });
    if (status === "PUBLISHED") assertComplete(content);

    await tx.recipe.update({
      where: { id },
      data: {
        name: savedName(content),
        personalNotes: content.personalNotes,
        updatedAt: new Date(),
      },
    });
    const knownIds = await lineIds(tx, id);
    const ofRecipe = { where: { recipeId: id } };
    await tx.ingredientGroup.deleteMany(ofRecipe);
    await tx.preparationStep.deleteMany(ofRecipe);
    await tx.recipeTip.deleteMany(ofRecipe);
    await tx.recipeCategory.deleteMany(ofRecipe);
    await tx.recipeTag.deleteMany(ofRecipe);
    await writeContent(tx, id, content, knownIds);
    return getRecipe(tx, id);
  });
}

/** Turns a draft into a published recipe, or reports what it still lacks. */
export function publishRecipe(
  db: DatabaseClient,
  id: string,
  expectedVersion: number,
): Promise<Recipe> {
  return inTransaction(db, async (tx) => {
    await startChange(tx, id, expectedVersion);
    assertComplete(recipeContent(await getRecipe(tx, id)));
    await tx.recipe.update({
      where: { id },
      data: { status: "PUBLISHED", updatedAt: new Date() },
    });
    return getRecipe(tx, id);
  });
}

/** Does not count as an edit, so the modification date stays. */
export function setFavourite(
  db: DatabaseClient,
  id: string,
  isFavourite: boolean,
): Promise<Recipe> {
  return inTransaction(db, async (tx) => {
    await startChange(tx, id);
    await tx.recipe.update({ where: { id }, data: { isFavourite } });
    return getRecipe(tx, id);
  });
}

// --- Photographs ------------------------------------------------------------

/** Sets, replaces or removes the dish photograph. The replaced image itself is kept. */
export function setDishPhoto(
  db: DatabaseClient,
  recipeId: string,
  assetId: string | null,
): Promise<Recipe> {
  return inTransaction(db, async (tx) => {
    await startChange(tx, recipeId);
    await writePhotos(tx, recipeId, "DISH", assetId ? [assetId] : []);
    return finishEdit(tx, recipeId);
  });
}

/**
 * Gives a recipe its first photograph of the dish. Returns false, and changes nothing, if it has
 * one already or is gone. It is no edit of the user, so the modification date stays.
 */
export function addMissingDishPhoto(
  db: DatabaseClient,
  recipeId: string,
  assetId: string,
): Promise<boolean> {
  return inTransaction(db, async (tx) => {
    // Locks the recipe, so that the user cannot choose another photograph in the meantime.
    const { count } = await tx.recipe.updateMany({
      where: { id: recipeId, deletedAt: null, media: { none: { role: "DISH" } } },
      data: { version: { increment: 1 } },
    });
    if (count === 0) return false;
    await writePhotos(tx, recipeId, "DISH", [assetId]);
    return true;
  });
}

/** Adds photographs of the original recipe after those it already has. */
export function addOriginalPhotos(
  db: DatabaseClient,
  recipeId: string,
  assetIds: string[],
): Promise<Recipe> {
  return inTransaction(db, async (tx) => {
    await startChange(tx, recipeId);
    const present = await tx.recipeMedia.findMany({
      where: { recipeId, role: "ORIGINAL" },
      orderBy: { position: "asc" },
    });
    const presentIds = new Set(present.map((item) => item.assetId));
    const added = [...new Set(assetIds)].filter((id) => !presentIds.has(id));
    const start = (present.at(-1)?.position ?? -1) + 1;

    await keepAssets(tx, added, "ORIGINAL");
    await tx.recipeMedia.createMany({
      data: added.map((assetId, index) => ({
        recipeId,
        assetId,
        role: "ORIGINAL",
        position: start + index,
      })),
    });
    return finishEdit(tx, recipeId);
  });
}

/** Detaches a photograph from this recipe. The image itself is kept. */
export function removeOriginalPhoto(
  db: DatabaseClient,
  recipeId: string,
  assetId: string,
): Promise<Recipe> {
  return inTransaction(db, async (tx) => {
    await startChange(tx, recipeId);
    const { count } = await tx.recipeMedia.deleteMany({
      where: { recipeId, assetId, role: "ORIGINAL" },
    });
    if (count === 0) {
      throw new RecordNotFoundError(`Recipe ${recipeId} has no original ${assetId}`);
    }
    return finishEdit(tx, recipeId);
  });
}

// --- Trash ------------------------------------------------------------------

/** Moves a recipe to the trash. Nothing it contains is removed. */
export function moveRecipeToTrash(db: DatabaseClient, id: string): Promise<Recipe> {
  return inTransaction(db, async (tx) => {
    await startChange(tx, id);
    await tx.recipe.update({ where: { id }, data: { deletedAt: new Date() } });
    return getRecipe(tx, id);
  });
}

/** Recipes in the trash, the last deleted one first, with their photographs. */
export async function listTrash(db: DatabaseClient) {
  const rows = await db.recipe.findMany({
    where: { deletedAt: { not: null } },
    orderBy: [{ deletedAt: "desc" }, { id: "desc" }],
    include: { media: recipeInclude.media },
  });
  return rows.map(({ media, deletedAt, ...recipe }) => {
    const ofRole = (role: PhotoRole) => media.find((item) => item.role === role)?.asset;
    return {
      ...recipe,
      // The condition above guarantees it.
      deletedAt: deletedAt!,
      photo: ofRole("DISH") ?? ofRole("ORIGINAL") ?? null,
    };
  });
}

/** Takes a recipe out of the trash. Everything it had is still there. */
export function restoreRecipe(db: DatabaseClient, id: string): Promise<Recipe> {
  return inTransaction(db, async (tx) => {
    const { count } = await tx.recipe.updateMany({
      where: { id, deletedAt: { not: null } },
      data: { deletedAt: null, version: { increment: 1 } },
    });
    if (count === 0) throw new RecordNotFoundError(`Recipe ${id} is not in the trash`);
    return getRecipe(tx, id);
  });
}

/** Permanently deletes one recipe, and only if it is in the trash. */
export async function deleteFromTrash(db: DatabaseClient, id: string): Promise<void> {
  const { count } = await db.recipe.deleteMany({
    where: { id, deletedAt: { not: null } },
  });
  if (count === 0) throw new RecordNotFoundError(`Recipe ${id} is not in the trash`);
}

/**
 * Permanently deletes recipes that went to the trash before the given time, and returns
 * how many. Recipes outside the trash are never touched. Their images are left to the cleanup.
 */
export async function purgeTrash(db: DatabaseClient, trashedBefore: Date) {
  const { count } = await db.recipe.deleteMany({
    where: { deletedAt: { lt: trashedBefore } },
  });
  return count;
}

// --- Helpers ----------------------------------------------------------------

const textOf = (line: Line) => (typeof line === "string" ? line : line.text);

const savedName = ({ name }: Pick<RecipeContent, "name">) => name && capitalizeName(name);

function textOnly(content: RecipeChange): RecipeContent {
  return {
    name: savedName(content),
    personalNotes: content.personalNotes,
    tips: content.tips,
    categoryIds: content.categoryIds,
    tagIds: content.tagIds,
    ingredientGroups: content.ingredientGroups.map(({ name, ingredients }) => ({
      name,
      ingredients: ingredients.map(textOf),
    })),
    steps: content.steps.map(textOf),
  };
}

/** Categories and tags have no order of their own. */
function comparable(content: RecipeContent): RecipeContent {
  const sorted = (ids: string[]) => [...new Set(ids)].sort();
  return {
    ...content,
    categoryIds: sorted(content.categoryIds),
    tagIds: sorted(content.tagIds),
  };
}

function assertComplete(content: RecipeChange) {
  const result = publishedRecipeSchema.safeParse(textOnly(content));
  if (!result.success) throw new RecipeIncompleteError(toErrorIssues(result.error));
}

/**
 * Raises the version, which also locks the recipe until the transaction ends. Every
 * change starts here, so two changes to one recipe always run one after the other.
 */
async function startChange(tx: Transaction, id: string, expectedVersion?: number) {
  const { count } = await tx.recipe.updateMany({
    where: { id, deletedAt: null, version: expectedVersion },
    data: { version: { increment: 1 } },
  });
  if (count > 0) return;

  const recipe = await tx.recipe.findUnique({ where: { id } });
  if (!recipe) throw new RecordNotFoundError(`Recipe ${id} does not exist`);
  if (recipe.deletedAt) throw new RecordNotFoundError(`Recipe ${id} is in the trash`);
  throw new VersionConflictError(
    `Recipe ${id} is at version ${recipe.version}, not ${expectedVersion}`,
  );
}

async function finishEdit(tx: Transaction, id: string): Promise<Recipe> {
  await tx.recipe.update({ where: { id }, data: { updatedAt: new Date() } });
  return getRecipe(tx, id);
}

/** The ids of all groups, ingredients and steps of a recipe. */
async function lineIds(tx: Transaction, recipeId: string): Promise<Set<string>> {
  const select = { id: true } as const;
  const rows = [
    ...(await tx.ingredientGroup.findMany({ where: { recipeId }, select })),
    ...(await tx.ingredient.findMany({ where: { group: { recipeId } }, select })),
    ...(await tx.preparationStep.findMany({ where: { recipeId }, select })),
  ];
  return new Set(rows.map(({ id }) => id));
}

async function writeContent(
  tx: Transaction,
  recipeId: string,
  content: RecipeChange,
  knownIds = new Set<string>(),
) {
  // Each id is used once, and one from elsewhere is ignored: the database chooses another.
  const keepId = (id?: string) => (id && knownIds.delete(id) ? id : undefined);
  const ordered = (lines: Line[]) =>
    lines.map((line, position) => ({
      id: typeof line === "string" ? undefined : keepId(line.id),
      text: textOf(line),
      position,
    }));
  const ofRecipe = (lines: Line[]) =>
    ordered(lines).map((line) => ({ ...line, recipeId }));

  for (const [position, group] of content.ingredientGroups.entries()) {
    await tx.ingredientGroup.create({
      data: {
        id: keepId(group.id),
        recipeId,
        position,
        name: group.name,
        ingredients: { createMany: { data: ordered(group.ingredients) } },
      },
    });
  }
  await tx.preparationStep.createMany({ data: ofRecipe(content.steps) });
  await tx.recipeTip.createMany({ data: ofRecipe(content.tips) });
  if (content.photos) {
    const { dishPhotoId, originalPhotoIds } = content.photos;
    await writePhotos(tx, recipeId, "DISH", dishPhotoId ? [dishPhotoId] : []);
    await writePhotos(tx, recipeId, "ORIGINAL", originalPhotoIds);
  }

  try {
    await tx.recipeCategory.createMany({
      data: [...new Set(content.categoryIds)].map((categoryId) => ({
        recipeId,
        categoryId,
      })),
    });
    await tx.recipeTag.createMany({
      data: [...new Set(content.tagIds)].map((tagId) => ({ recipeId, tagId })),
    });
  } catch (error) {
    if (!isForeignKeyViolation(error)) throw error;
    throw new RecordNotFoundError("A category or tag does not exist", { cause: error });
  }
}

/**
 * Replaces the links of one role, and touches neither the other role nor any image. The
 * cleanup deletes images that nothing uses any more after some time.
 */
async function writePhotos(
  tx: Transaction,
  recipeId: string,
  role: PhotoRole,
  assetIds: string[],
) {
  const ids = [...new Set(assetIds)];
  await tx.recipeMedia.deleteMany({ where: { recipeId, role } });
  await keepAssets(tx, ids, role);
  await tx.recipeMedia.createMany({
    data: ids.map((assetId, position) => ({ recipeId, assetId, role, position })),
  });
}

/** Makes temporary images permanent, because a recipe is about to use them. */
async function keepAssets(tx: Transaction, assetIds: string[], role: PhotoRole) {
  const { count } = await tx.mediaAsset.updateMany({
    where: { id: { in: assetIds }, role },
    data: { expiresAt: null },
  });
  if (count !== assetIds.length) throw new RecordNotFoundError("An image does not exist");
}
