import { endUnwanted, type NewDishImage } from "./dish-images";
import type { JobStatus, Prisma } from "./generated/client";
import { getCollectionRecipes, type Recipe } from "./recipes";
import { type DatabaseClient, inTransaction } from "./transaction";

/*
 * A run is one order of the user for photographs of all recipes that have none. It is a set of
 * jobs with the same `runId`, so it goes on without the page and after a restart. A finished
 * image goes into its recipe at once, but only if the recipe still has none.
 */

const WAITING: JobStatus[] = ["QUEUED", "RUNNING", "RETRYABLE"];

/** Published recipes outside the trash without a photograph of the dish. */
async function missing(db: DatabaseClient): Promise<Prisma.RecipeWhereInput> {
  // The user already has an image of these recipes to choose, or will have one soon.
  const undecided = await db.imageGenerationJob.findMany({
    where: {
      runId: null,
      decision: null,
      OR: [{ status: { in: WAITING } }, { status: "SUCCEEDED", assetId: { not: null } }],
    },
    select: { recipeId: true },
  });
  return {
    status: "PUBLISHED",
    deletedAt: null,
    media: { none: { role: "DISH" } },
    id: { notIn: undecided.map(({ recipeId }) => recipeId) },
  };
}

/** Whether a recipe still needs the image of a run. Asked before the image is paid for. */
export async function isDishPhotoMissing(
  db: DatabaseClient,
  recipeId: string,
): Promise<boolean> {
  const where = await missing(db);
  return (await db.recipe.count({ where: { AND: [where, { id: recipeId }] } })) > 0;
}

/**
 * Queues an image for every recipe without a photograph. Nothing happens if this run exists, or
 * if another one is still working.
 */
export function startDishImageRun(
  db: DatabaseClient,
  runId: string,
  describe: (recipe: Recipe) => Omit<NewDishImage, "id" | "recipeId">,
): Promise<void> {
  return inTransaction(db, async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('dish-image-run', 0))`;
    const existing = await tx.imageGenerationJob.findFirst({
      where: { OR: [{ runId }, { runId: { not: null }, status: { in: WAITING } }] },
    });
    if (existing) return;
    const found = await tx.recipe.findMany({
      where: await missing(tx),
      select: { id: true },
    });
    const recipes = await getCollectionRecipes(
      tx,
      found.map(({ id }) => id),
    );
    await tx.imageGenerationJob.createMany({
      data: recipes.map((recipe) => ({
        ...describe(recipe),
        recipeId: recipe.id,
        runId,
      })),
    });
  });
}

/** Ends a run after the image that is being made now, because that one is paid for already. */
export async function stopDishImageRuns(db: DatabaseClient): Promise<void> {
  await inTransaction(db, async (tx) => {
    const jobs = await tx.imageGenerationJob.updateManyAndReturn({
      where: {
        runId: { not: null },
        decision: null,
        status: { in: ["QUEUED", "RETRYABLE"] },
      },
      data: { decision: "DISCARDED", decidedAt: new Date() },
      select: { id: true },
    });
    await endUnwanted(
      tx,
      jobs.map(({ id }) => id),
    );
  });
}

export type DishImageRun = {
  id: string;
  /** Photographs that went into recipes. */
  added: number;
  /** Recipes whose image could not be made. */
  failed: number;
  /** Images that are still to come. */
  waiting: number;
  /** Why the last failed one failed. */
  errorCode: string | null;
};

/** How many recipes have no photograph, and the newest run if it began after `since`. */
export async function getDishImageRun(
  db: DatabaseClient,
  since: Date,
): Promise<{ missing: number; run: DishImageRun | null }> {
  // In this order, so that the count of a finished run is never from before its last image.
  const run = await newestRun(db, since);
  return { missing: await db.recipe.count({ where: await missing(db) }), run };
}

async function newestRun(db: DatabaseClient, since: Date): Promise<DishImageRun | null> {
  const newest = await db.imageGenerationJob.findFirst({
    where: { runId: { not: null }, createdAt: { gt: since } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { runId: true },
  });
  if (!newest?.runId) return null;
  const jobs = await db.imageGenerationJob.findMany({
    where: { runId: newest.runId },
    select: { status: true, decision: true, errorCode: true },
    orderBy: { finishedAt: "asc" },
  });
  // The rest was stopped, or its recipes got a photograph in another way.
  const failed = jobs.filter(
    ({ status, errorCode }) => status === "FAILED" && errorCode !== "CANCELLED",
  );
  return {
    id: newest.runId,
    added: jobs.filter(({ decision }) => decision === "ACCEPTED").length,
    failed: failed.length,
    waiting: jobs.filter(({ status }) => WAITING.includes(status)).length,
    errorCode: failed.at(-1)?.errorCode ?? null,
  };
}
