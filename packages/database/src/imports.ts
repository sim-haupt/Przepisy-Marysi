import { randomUUID } from "node:crypto";
import type { ImportDraftContent, RecognitionErrorCode } from "@przepisy/shared";
import { RecordNotFoundError } from "./errors";
import type { ImportJob, Prisma } from "./generated/client";
import { type DatabaseClient, inTransaction } from "./transaction";

/*
 * Jobs that read recipes from photographs or text. A process claims a job for a while and has
 * to renew the claim. If it stops, the claim runs out and another process continues.
 */

const withPhotos = {
  orderBy: { position: "asc" },
  include: { asset: { include: { variants: true } } },
} as const;

export const withResult = {
  media: withPhotos,
  drafts: {
    where: { status: { not: "REPLACED" } },
    orderBy: { position: "asc" },
    include: { media: withPhotos },
  },
} satisfies Prisma.ImportJobInclude;

/** A job with its photographs and its drafts, without those that were merged or split. */
export type Import = Prisma.ImportJobGetPayload<{ include: typeof withResult }>;

/** Another process has taken over the job, so this one must not write to it any more. */
export class ClaimLostError extends Error {
  override name = "ClaimLostError";
}

export type NewImport = {
  /** Chosen by the caller. A second call with the same id changes nothing. */
  id: string;
  fingerprint: string;
  sourceText: string | null;
  /** In the order of the pages. */
  photoIds: string[];
};

/**
 * Queues a job. Returns an earlier one instead if it has the same id, or if it has read or will
 * read the same and none of its recipes was saved or discarded. Failed and closed jobs do not
 * count.
 */
export function createImport(
  db: DatabaseClient,
  { id, fingerprint, sourceText, photoIds }: NewImport,
): Promise<Import> {
  return inTransaction(db, async (tx) => {
    // Two equal requests at the same moment wait for each other here.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${fingerprint}, 0))`;
    const existing = await tx.importJob.findFirst({
      where: {
        OR: [
          { id },
          {
            fingerprint,
            status: { not: "FAILED" },
            closedAt: null,
            drafts: { none: { status: { in: ["SAVED", "DISCARDED"] } } },
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      include: withResult,
    });
    if (existing) return existing;
    return tx.importJob.create({
      data: {
        id,
        fingerprint,
        sourceText,
        media: { create: photoIds.map((assetId, position) => ({ assetId, position })) },
      },
      include: withResult,
    });
  });
}

export async function getImport(db: DatabaseClient, id: string): Promise<Import> {
  const job = await db.importJob.findUnique({ where: { id }, include: withResult });
  if (!job) throw new RecordNotFoundError(`Import ${id} does not exist`);
  return job;
}

/** A job that this process works on. */
export type ClaimedImport = Import & { claimId: string };

/** Takes the next job that is due, or one whose process has stopped. */
export async function claimImport(
  db: DatabaseClient,
  now: Date,
  claimedUntil: Date,
): Promise<ClaimedImport | null> {
  const claimId = randomUUID();
  const claimed = await db.$queryRaw<{ id: string }[]>`
    UPDATE import_job
    SET status = 'RUNNING', attempts = attempts + 1, claim_id = ${claimId}::uuid,
      claimed_until = ${claimedUntil}, started_at = coalesce(started_at, ${now})
    WHERE id = (
      SELECT id FROM import_job
      WHERE (status IN ('QUEUED', 'RETRYABLE') AND next_attempt_at <= ${now}
          AND closed_at IS NULL)
        OR (status = 'RUNNING' AND claimed_until < ${now})
      ORDER BY next_attempt_at, created_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`;
  return claimed[0] ? { ...(await getImport(db, claimed[0].id)), claimId } : null;
}

type Claim = Pick<ClaimedImport, "id" | "claimId">;

async function change(
  db: DatabaseClient,
  { id, claimId }: Claim,
  data: Prisma.ImportJobUpdateManyMutationInput,
) {
  const { count } = await db.importJob.updateMany({ where: { id, claimId }, data });
  if (count === 0) throw new ClaimLostError(`Import ${id} belongs to another process`);
}

const RELEASED = { claimId: null, claimedUntil: null };

/** Keeps the job for longer, and records what is known about the request to OpenAI. */
export function continueImport(
  db: DatabaseClient,
  claim: Claim,
  claimedUntil: Date,
  request: Partial<
    Pick<
      ImportJob,
      "submissionKey" | "submittedAt" | "responseId" | "model" | "promptVersion"
    >
  > = {},
): Promise<void> {
  return change(db, claim, { claimedUntil, ...request });
}

/** Gives the job back at once, because this process is stopping. It does not count as an attempt. */
export function releaseImport(db: DatabaseClient, claim: Claim): Promise<void> {
  return change(db, claim, {
    ...RELEASED,
    status: "QUEUED",
    attempts: { decrement: 1 },
    nextAttemptAt: new Date(),
  });
}

/** Records a failure. The job runs again at `nextAttemptAt`, or never if that is null. */
export function failImport(
  db: DatabaseClient,
  claim: Claim,
  {
    errorCode,
    nextAttemptAt,
    keepRequest,
  }: {
    errorCode: RecognitionErrorCode;
    nextAttemptAt: Date | null;
    /** The request to OpenAI may still have a result, so the next attempt continues with it. */
    keepRequest: boolean;
  },
): Promise<void> {
  return change(db, claim, {
    ...RELEASED,
    errorCode,
    ...(nextAttemptAt
      ? { status: "RETRYABLE", nextAttemptAt }
      : { status: "FAILED", finishedAt: new Date() }),
    ...(!keepRequest && { submissionKey: null, submittedAt: null, responseId: null }),
  });
}

/** Saves the recipes that were found, for a later review. All of them or none. */
export function completeImport(
  db: DatabaseClient,
  claim: Claim,
  result: {
    warnings: string[];
    drafts: { content: ImportDraftContent; photoIds: string[] }[];
  },
): Promise<void> {
  return inTransaction(db, async (tx) => {
    await change(tx, claim, {
      ...RELEASED,
      status: "SUCCEEDED",
      finishedAt: new Date(),
      errorCode: null,
      warnings: result.warnings,
    });
    for (const [position, { content, photoIds }] of result.drafts.entries()) {
      await tx.importDraft.create({
        data: {
          jobId: claim.id,
          position,
          content,
          media: {
            create: photoIds.map((assetId, index) => ({ assetId, position: index })),
          },
        },
      });
    }
  });
}
