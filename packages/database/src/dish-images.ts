import { randomUUID } from "node:crypto";
import type { DishImageErrorCode } from "@przepisy/shared";
import { RecordNotFoundError, VersionConflictError } from "./errors";
import type { Prisma } from "./generated/client";
import { ClaimLostError } from "./imports";
import type { Media } from "./media";
import { addMissingDishPhoto } from "./recipes";
import { type DatabaseClient, inTransaction, type Transaction } from "./transaction";

/*
 * Jobs that make images of dishes. A process claims a job as it does with imports. Beside its
 * status, a job has a decision: whether the user wants the image. These functions touch no
 * image except those that the jobs themselves have made, and no recipe except those of a run
 * (see dish-image-runs.ts).
 */

const withAsset = {
  asset: { include: { variants: true } },
} satisfies Prisma.ImageGenerationJobInclude;

export type DishImageJob = Prisma.ImageGenerationJobGetPayload<{
  include: typeof withAsset;
}>;

export type NewDishImage = Pick<
  DishImageJob,
  "id" | "recipeId" | "model" | "quality" | "prompt" | "promptVersion"
>;

/** Runs one change to the images of a recipe at a time. */
function changeImages<T>(
  db: DatabaseClient,
  recipeId: string,
  change: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return inTransaction(db, async (tx) => {
    const key = `dish-images:${recipeId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    return change(tx);
  });
}

/**
 * Queues a job. Nothing happens if one with this id exists, or if another image of the same
 * recipe is on its way. Earlier failures are put aside. The user looks at the result, also when
 * a run is already making an image of this recipe.
 */
export function createDishImage(db: DatabaseClient, job: NewDishImage): Promise<void> {
  const { id, recipeId } = job;
  return changeImages(db, recipeId, async (tx) => {
    await tx.imageGenerationJob.updateMany({
      where: { recipeId, runId: { not: null }, decision: null, status: "RUNNING" },
      data: { runId: null },
    });
    await discard(tx, { recipeId, runId: { not: null } });
    const existing = await tx.imageGenerationJob.findFirst({
      where: {
        OR: [
          { id },
          {
            recipeId,
            decision: null,
            status: { in: ["QUEUED", "RUNNING", "RETRYABLE"] },
          },
        ],
      },
    });
    if (existing) return;
    await discard(tx, { recipeId, status: "FAILED" });
    await tx.imageGenerationJob.create({ data: job });
  });
}

/** The images among which the user can choose, the newest last. */
export function listDishImages(
  db: DatabaseClient,
  recipeId: string,
): Promise<DishImageJob[]> {
  return db.imageGenerationJob.findMany({
    where: {
      recipeId,
      runId: null,
      decision: null,
      // The cleanup may have deleted an old image a moment before its job.
      NOT: { status: "SUCCEEDED", assetId: null },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: withAsset,
  });
}

/**
 * Marks an image as wanted and discards the others of its recipe. Until a recipe is saved with
 * it, it lives at least until `expiresAt`. A repeated call returns the same image.
 */
export async function acceptDishImage(
  db: DatabaseClient,
  id: string,
  expiresAt: Date,
): Promise<Media> {
  const { recipeId } = await getJob(db, id);
  return changeImages(db, recipeId, async (tx) => {
    const { asset, decision } = await getJob(tx, id);
    if (!asset) throw new RecordNotFoundError(`Job ${id} has no image`);
    if (decision === "DISCARDED") {
      throw new VersionConflictError(`The image of job ${id} was discarded`);
    }
    await tx.imageGenerationJob.updateMany({
      where: { id, decision: null },
      data: { decision: "ACCEPTED", decidedAt: new Date() },
    });
    await tx.mediaAsset.updateMany({
      where: { id: asset.id, expiresAt: { lt: expiresAt } },
      data: { expiresAt },
    });
    await discard(tx, { recipeId });
    return asset;
  });
}

async function getJob(db: DatabaseClient, id: string): Promise<DishImageJob> {
  const job = await db.imageGenerationJob.findUnique({
    where: { id },
    include: withAsset,
  });
  if (!job) throw new RecordNotFoundError(`Image generation ${id} does not exist`);
  return job;
}

/** Stops and discards all images of a recipe that the user has not accepted. */
export function discardDishImages(db: DatabaseClient, recipeId: string): Promise<void> {
  return changeImages(db, recipeId, (tx) => discard(tx, { recipeId, runId: null }));
}

async function discard(tx: Transaction, which: Prisma.ImageGenerationJobWhereInput) {
  const jobs = await tx.imageGenerationJob.updateManyAndReturn({
    where: { ...which, decision: null },
    data: { decision: "DISCARDED", decidedAt: new Date() },
    select: { id: true, assetId: true },
  });
  await endUnwanted(
    tx,
    jobs.map(({ id }) => id),
  );
  await expireUnwanted(
    tx,
    jobs.flatMap(({ assetId }) => assetId ?? []),
  );
}

/** A discarded job that nobody works on is over. A running one is ended by its process. */
export async function endUnwanted(tx: Transaction, ids: string[]) {
  await tx.imageGenerationJob.updateMany({
    where: {
      id: { in: ids },
      decision: "DISCARDED",
      status: { in: ["QUEUED", "RETRYABLE"] },
    },
    data: {
      status: "FAILED",
      errorCode: "CANCELLED" satisfies DishImageErrorCode,
      finishedAt: new Date(),
    },
  });
}

/**
 * Lets the next cleanup delete images that only discarded jobs have made. It never touches one
 * in a recipe, whose last day is null, nor an uploaded or an original photograph.
 */
async function expireUnwanted(tx: Transaction, assetIds: string[]) {
  const now = new Date();
  await tx.mediaAsset.updateMany({
    where: {
      id: { in: assetIds },
      role: "DISH",
      origin: "GENERATED",
      expiresAt: { gt: now },
      recipes: { none: {} },
      imageGenerationJobs: {
        none: { OR: [{ decision: null }, { decision: "ACCEPTED" }] },
      },
    },
    data: { expiresAt: now },
  });
}

// --- Working on jobs ----------------------------------------------------------

/** A job that this process works on. */
export type ClaimedDishImage = DishImageJob & { claimId: string };

/**
 * Takes the next job that is due, or one whose process has stopped. A run makes one image after
 * the other, and waits while the user asks for a single one.
 */
export async function claimDishImage(
  db: DatabaseClient,
  now: Date,
  claimedUntil: Date,
): Promise<ClaimedDishImage | null> {
  const claimId = randomUUID();
  return inTransaction(db, async (tx) => {
    // One claim at a time. Otherwise two of them could begin with the same run together.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('dish-image-claim', 0))`;
    const claimed = await tx.$queryRaw<{ id: string }[]>`
    UPDATE image_generation_job
    SET status = 'RUNNING', attempts = attempts + 1, claim_id = ${claimId}::uuid,
      claimed_until = ${claimedUntil}, started_at = coalesce(started_at, ${now})
    WHERE id = (
      SELECT id FROM image_generation_job
      WHERE ((status IN ('QUEUED', 'RETRYABLE') AND next_attempt_at <= ${now})
          OR (status = 'RUNNING' AND claimed_until < ${now}))
        AND (run_id IS NULL OR NOT EXISTS (
          SELECT FROM image_generation_job busy
          WHERE busy.run_id IS NOT NULL AND busy.status = 'RUNNING'
            AND busy.claimed_until >= ${now}))
      ORDER BY run_id IS NOT NULL, next_attempt_at, created_at, id
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`;
    return claimed[0] ? { ...(await getJob(tx, claimed[0].id)), claimId } : null;
  });
}

type Claim = Pick<ClaimedDishImage, "id" | "claimId">;

/** Changes a job that belongs to this process, and returns it. */
async function change(
  db: DatabaseClient,
  { id, claimId }: Claim,
  data: Prisma.ImageGenerationJobUncheckedUpdateManyInput,
) {
  const [job] = await db.imageGenerationJob.updateManyAndReturn({
    where: { id, claimId },
    data,
  });
  if (!job) throw new ClaimLostError(`Image generation ${id} belongs to another process`);
  return job;
}

const RELEASED = { claimId: null, claimedUntil: null };

/** Keeps the job for longer. Returns false when the user does not want the image any more. */
export async function continueDishImage(
  db: DatabaseClient,
  claim: Claim,
  claimedUntil: Date,
): Promise<boolean> {
  const { decision } = await change(db, claim, { claimedUntil });
  return decision !== "DISCARDED";
}

/** Gives the job back at once, because this process is stopping. It does not count as an attempt. */
export function releaseDishImage(db: DatabaseClient, claim: Claim): Promise<void> {
  return inTransaction(db, async (tx) => {
    await change(tx, claim, {
      ...RELEASED,
      status: "QUEUED",
      attempts: { decrement: 1 },
      nextAttemptAt: new Date(),
    });
    await endUnwanted(tx, [claim.id]);
  });
}

/** Records a failure. The job runs again at `nextAttemptAt`, or never if that is null. */
export function failDishImage(
  db: DatabaseClient,
  claim: Claim,
  {
    errorCode,
    nextAttemptAt,
  }: { errorCode: DishImageErrorCode; nextAttemptAt: Date | null },
): Promise<void> {
  return inTransaction(db, async (tx) => {
    await change(tx, claim, {
      ...RELEASED,
      errorCode,
      ...(nextAttemptAt
        ? { status: "RETRYABLE", nextAttemptAt }
        : { status: "FAILED", finishedAt: new Date() }),
    });
    await endUnwanted(tx, [claim.id]);
  });
}

/**
 * Connects the stored image with its job. If the user has cancelled meanwhile, it expires. The
 * image of a run goes into its recipe, unless the recipe has got another one.
 */
export function completeDishImage(
  db: DatabaseClient,
  claim: Claim,
  assetId: string,
): Promise<void> {
  return inTransaction(db, async (tx) => {
    const { decision, runId, recipeId } = await change(tx, claim, {
      ...RELEASED,
      status: "SUCCEEDED",
      finishedAt: new Date(),
      errorCode: null,
      assetId,
    });
    if (runId && !decision) {
      const isUsed = await addMissingDishPhoto(tx, recipeId, assetId);
      await tx.imageGenerationJob.update({
        where: { id: claim.id },
        data: { decision: isUsed ? "ACCEPTED" : "DISCARDED", decidedAt: new Date() },
      });
      if (!isUsed) await expireUnwanted(tx, [assetId]);
    } else if (decision === "DISCARDED") await expireUnwanted(tx, [assetId]);
  });
}

// --- Cleaning up --------------------------------------------------------------

/**
 * Discards images that the user has left without a decision since `undecidedSince`, and deletes
 * jobs without an image that ended before `endedBefore`. The job of an existing image stays,
 * because it says how the image was made.
 */
export async function cleanUpDishImages(
  db: DatabaseClient,
  { undecidedSince, endedBefore }: { undecidedSince: Date; endedBefore: Date },
): Promise<void> {
  await inTransaction(db, (tx) => discard(tx, { createdAt: { lt: undecidedSince } }));
  await db.imageGenerationJob.deleteMany({
    where: { decision: { not: null }, assetId: null, finishedAt: { lt: endedBefore } },
  });
}
