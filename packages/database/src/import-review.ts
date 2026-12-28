import {
  type ImportDraftContent,
  importDraftContentSchema,
  type RecipeInput,
  recipeInputSchema,
  type SimilarDraft,
} from "@przepisy/shared";
import {
  RecordNotFoundError,
  ReviewIncompleteError,
  VersionConflictError,
} from "./errors";
import { getImport, type Import, withResult } from "./imports";
import { ensureTags } from "./labels";
import { getRecipe, publishNewRecipe, type Recipe, type RecipeChange } from "./recipes";
import { findSimilarRecipes, recipeSimilarity } from "./similar-recipes";
import { type DatabaseClient, inTransaction, type Transaction } from "./transaction";

/*
 * What the user does with a finished import. A draft holds what was read, and its review what
 * the user has checked. `saveReviewedDrafts` is the only way from an import to a recipe, and it
 * reads nothing but the review.
 */

const OPEN_IMPORTS = 20;

/** Imports that wait for the AI or for the user, the newest first. */
export function listOpenImports(db: DatabaseClient): Promise<Import[]> {
  return db.importJob.findMany({
    where: {
      closedAt: null,
      OR: [{ drafts: { none: {} } }, { drafts: { some: { status: "PENDING_REVIEW" } } }],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: OPEN_IMPORTS,
    include: withResult,
  });
}

/** Changes one import at a time, so that two requests cannot both use the same draft. */
function changeImport<T>(
  db: DatabaseClient,
  id: string,
  change: (tx: Transaction, job: Import) => Promise<T>,
): Promise<T> {
  return inTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT id FROM import_job WHERE id = ${id}::uuid FOR UPDATE`;
    return change(tx, await getImport(tx, id));
  });
}

/** Queues a job again that has failed or waits for its next attempt. */
export function retryImport(db: DatabaseClient, id: string): Promise<Import> {
  return changeImport(db, id, async (tx, job) => {
    if (job.status === "RETRYABLE") {
      await tx.importJob.update({ where: { id }, data: { nextAttemptAt: new Date() } });
    } else if (job.status === "FAILED") {
      if (job.drafts.length > 0) {
        throw new VersionConflictError(`Import ${id} has recipes already`);
      }
      await tx.importJob.update({
        where: { id },
        data: {
          status: "QUEUED",
          attempts: 0,
          errorCode: null,
          finishedAt: null,
          closedAt: null,
          nextAttemptAt: new Date(),
        },
      });
    }
    // Any other job is on its way or done: the request was repeated.
    return getImport(tx, id);
  });
}

/** Puts an import aside for good. Saved recipes and all photographs stay. */
export function closeImport(db: DatabaseClient, id: string): Promise<Import> {
  return changeImport(db, id, async (tx) => {
    await tx.importJob.update({ where: { id }, data: { closedAt: new Date() } });
    await tx.importDraft.updateMany({
      where: { jobId: id, status: "PENDING_REVIEW" },
      data: { status: "DISCARDED" },
    });
    return getImport(tx, id);
  });
}

type Draft = Import["drafts"][number];

function draftOf(job: Import, draftId: string): Draft {
  const draft = job.drafts.find(({ id }) => id === draftId);
  if (!draft) throw new RecordNotFoundError(`Import ${job.id} has no draft ${draftId}`);
  return draft;
}

function assertPending({ id, status }: Draft) {
  if (status === "PENDING_REVIEW") return;
  throw new VersionConflictError(`Draft ${id} is ${status} already`);
}

/** Every uncertainty has to go on or to be settled. None may simply disappear. */
function assertSettled(draft: Draft, settled: Set<string>) {
  const { uncertainties } = importDraftContentSchema.parse(draft.content);
  const open = uncertainties.filter(({ id }) => !settled.has(id));
  if (open.length === 0) return;
  throw new ReviewIncompleteError(
    `Draft ${draft.id} has ${open.length} open uncertainties`,
  );
}

async function linkPhotos(tx: Transaction, draftId: string, photoIds: string[]) {
  const ids = [...new Set(photoIds)];
  const known = await tx.mediaAsset.count({
    where: { id: { in: ids }, role: "ORIGINAL" },
  });
  if (known !== ids.length) throw new RecordNotFoundError("A photograph does not exist");
  await tx.importDraftMedia.deleteMany({ where: { draftId } });
  await tx.importDraftMedia.createMany({
    data: ids.map((assetId, position) => ({ draftId, assetId, position })),
  });
}

export type NewDraft = { id: string; content: ImportDraftContent; photoIds: string[] };

/**
 * Puts new drafts in the place of others, to merge or to split them, or adds the first ones. The
 * replaced drafts stay in the database. A repeated call changes nothing.
 */
export function replaceDrafts(
  db: DatabaseClient,
  jobId: string,
  {
    replaces,
    settled,
    drafts,
  }: { replaces: string[]; settled: string[]; drafts: NewDraft[] },
): Promise<Import> {
  return changeImport(db, jobId, async (tx, job) => {
    if (job.drafts.some(({ id }) => id === drafts[0]?.id)) return job;
    const isDone = job.status === "SUCCEEDED" || job.status === "FAILED";
    if (!isDone || job.closedAt || (replaces.length === 0 && job.drafts.length > 0)) {
      throw new VersionConflictError(`Import ${jobId} cannot take these drafts now`);
    }
    const accounted = new Set([
      ...settled,
      ...drafts.flatMap(({ content }) => content.uncertainties.map(({ id }) => id)),
    ]);
    for (const id of replaces) {
      const draft = draftOf(job, id);
      assertPending(draft);
      assertSettled(draft, accounted);
    }

    // Free places first, because no two drafts may share one at any moment.
    const all = await tx.importDraft.findMany({
      where: { jobId },
      orderBy: { position: "asc" },
      select: { id: true, position: true, status: true },
    });
    const end = (all.at(-1)?.position ?? -1) + 1;
    const others = all.filter(({ id }) => !replaces.includes(id));
    const at = others.filter(
      ({ position }) =>
        position < (all.find(({ id }) => replaces.includes(id))?.position ?? end),
    ).length;
    const order = [
      ...others.slice(0, at).map(({ id }) => id),
      ...drafts.map(({ id }) => id),
      ...others.slice(at).map(({ id }) => id),
      ...replaces,
    ];
    await tx.importDraft.updateMany({
      where: { jobId },
      data: { position: { increment: end + order.length } },
    });
    await tx.importDraft.updateMany({
      where: { id: { in: replaces } },
      data: { status: "REPLACED" },
    });
    for (const [position, id] of order.entries()) {
      const added = drafts.find((draft) => draft.id === id);
      if (added) {
        await tx.importDraft.create({
          data: { id, jobId, position, content: added.content },
        });
        await linkPhotos(tx, id, added.photoIds);
      } else await tx.importDraft.update({ where: { id }, data: { position } });
    }
    return getImport(tx, jobId);
  });
}

/** Leaves a found recipe out, or takes it back in. A saved one stays what it is. */
export function excludeDraft(
  db: DatabaseClient,
  jobId: string,
  draftId: string,
  isExcluded: boolean,
): Promise<Import> {
  return changeImport(db, jobId, async (tx, job) => {
    const [from, to] = isExcluded
      ? (["PENDING_REVIEW", "DISCARDED"] as const)
      : (["DISCARDED", "PENDING_REVIEW"] as const);
    const { status } = draftOf(job, draftId);
    if (status === to) return job;
    if (status !== from || job.closedAt) {
      throw new VersionConflictError(`Draft ${draftId} is ${status} already`);
    }
    await tx.importDraft.update({ where: { id: draftId }, data: { status: to } });
    return getImport(tx, jobId);
  });
}

/** Records what the user has checked. Refuses while something uncertain is not settled. */
export function reviewDraft(
  db: DatabaseClient,
  jobId: string,
  draftId: string,
  { recipe, settled }: { recipe: RecipeInput; settled: string[] },
): Promise<Import> {
  return changeImport(db, jobId, async (tx, job) => {
    const draft = draftOf(job, draftId);
    assertPending(draft);
    assertSettled(draft, new Set(settled));
    await tx.importDraft.update({ where: { id: draftId }, data: { review: recipe } });
    // The draft now holds on to photographs that were added during the review.
    await linkPhotos(tx, draftId, recipe.originalPhotoIds);
    return getImport(tx, jobId);
  });
}

export type SaveDraftsResult =
  | { status: "saved"; job: Import; recipes: Recipe[] }
  | { status: "similar"; similar: SimilarDraft[] };

/**
 * Publishes reviewed drafts, all or none. Without `allowSimilar`, nothing is saved when one of
 * them resembles a recipe in the cookbook or another one of them. A recipe gets the id of its
 * draft, and a draft that is saved already is not saved again.
 */
export function saveReviewedDrafts(
  db: DatabaseClient,
  jobId: string,
  draftIds: string[],
  { allowSimilar }: { allowSimilar: boolean },
): Promise<SaveDraftsResult> {
  return changeImport(db, jobId, async (tx, job) => {
    const drafts = [...new Set(draftIds)].map((id) => draftOf(job, id));
    const reviewed = drafts.flatMap((draft) => {
      const { id } = draft;
      if (draft.status === "SAVED") return [];
      assertPending(draft);
      if (!draft.review) throw new ReviewIncompleteError(`Draft ${id} was not reviewed`);
      return [{ id, recipe: recipeInputSchema.parse(draft.review) }];
    });

    if (!allowSimilar) {
      const similar = await findSimilar(tx, reviewed);
      if (similar.length > 0) return { status: "similar", similar };
    }
    const recipes: Recipe[] = [];
    for (const { status, recipeId } of drafts) {
      if (status === "SAVED" && recipeId) recipes.push(await getRecipe(tx, recipeId));
    }
    for (const { id, recipe } of reviewed) {
      recipes.push(await publishNewRecipe(tx, id, await toRecipeChange(tx, recipe)));
      await tx.importDraft.update({
        where: { id },
        data: { status: "SAVED", recipeId: id },
      });
    }
    return { status: "saved", job: await getImport(tx, jobId), recipes };
  });
}

async function findSimilar(
  tx: Transaction,
  reviewed: { id: string; recipe: RecipeInput }[],
): Promise<SimilarDraft[]> {
  const comparable = reviewed.map(({ id, recipe }) => ({
    id,
    name: recipe.name,
    ingredients: recipe.ingredientGroups.flatMap((group) =>
      group.ingredients.map(({ text }) => text),
    ),
  }));
  const similar: SimilarDraft[] = [];
  for (const recipe of comparable) {
    const recipes = await findSimilarRecipes(tx, recipe, { exceptId: recipe.id });
    const drafts = comparable
      .filter((other) => other !== recipe && recipeSimilarity(recipe, other) > 0)
      .map(({ name }) => name);
    if (recipes.length + drafts.length === 0) continue;
    similar.push({ draftId: recipe.id, name: recipe.name, recipes, drafts });
  }
  return similar;
}

/** Turns a review into a recipe. Categories that were deleted since are left out. */
async function toRecipeChange(
  tx: Transaction,
  input: RecipeInput,
): Promise<RecipeChange> {
  const { tags, dishPhotoId, originalPhotoIds, ...recipe } = input;
  const categories = await tx.category.findMany({
    where: { id: { in: recipe.categoryIds } },
    select: { id: true },
  });
  return {
    ...recipe,
    categoryIds: categories.map(({ id }) => id),
    tagIds: await ensureTags(tx, tags),
    photos: { dishPhotoId, originalPhotoIds },
  };
}
