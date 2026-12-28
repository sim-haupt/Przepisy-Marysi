import type { NewMediaAsset, NewMediaVariant, PhotoRole } from "@przepisy/shared";
import { isForeignKeyViolation, MediaInUseError, RecordNotFoundError } from "./errors";
import type { Prisma } from "./generated/client";
import { type DatabaseClient, inTransaction, type Transaction } from "./transaction";

const withVariants = { variants: true } satisfies Prisma.MediaAssetInclude;

/** An image with its smaller copies. */
export type Media = Prisma.MediaAssetGetPayload<{ include: typeof withVariants }>;

/** Images that no recipe, also none in the trash, and no import refers to. */
const UNUSED = {
  recipes: { none: {} },
  importJobs: { none: {} },
  importDrafts: { none: {} },
} satisfies Prisma.MediaAssetWhereInput;

export async function getMedia(db: DatabaseClient, id: string): Promise<Media> {
  const asset = await db.mediaAsset.findUnique({ where: { id }, include: withVariants });
  if (!asset) throw new RecordNotFoundError(`Image ${id} does not exist`);
  return asset;
}

/**
 * Finds a file that is stored already. A temporary image then lives at least until
 * `expiresAt`.
 */
export async function findMediaByFingerprint(
  db: DatabaseClient,
  { sha256, role }: { sha256: string; role: PhotoRole },
  expiresAt: Date,
): Promise<Media | null> {
  await db.mediaAsset.updateMany({
    where: { sha256, role, expiresAt: { lt: expiresAt } },
    data: { expiresAt },
  });
  return db.mediaAsset.findUnique({
    where: { sha256_role: { sha256, role } },
    include: withVariants,
  });
}

/** Images that are stored already, by their files. */
export async function findMediaByFiles(
  db: DatabaseClient,
  files: { sha256: string; role: PhotoRole }[],
): Promise<Media[]> {
  const wanted = new Set(files.map(({ sha256, role }) => `${role} ${sha256}`));
  const found: Media[] = [];
  // A query takes a limited number of values.
  for (let start = 0; start < files.length; start += 1000) {
    const sha256 = files.slice(start, start + 1000).map((file) => file.sha256);
    found.push(
      ...(await db.mediaAsset.findMany({
        where: { sha256: { in: sha256 } },
        include: withVariants,
      })),
    );
  }
  const unique = new Map(found.map((media) => [media.id, media]));
  return [...unique.values()].filter(({ sha256, role }) =>
    wanted.has(`${role} ${sha256}`),
  );
}

/** Returns those of the images that exist, and lets temporary ones live until `expiresAt`. */
export async function renewMedia(
  db: DatabaseClient,
  ids: string[],
  expiresAt: Date,
): Promise<Media[]> {
  await db.mediaAsset.updateMany({
    where: { id: { in: ids }, expiresAt: { lt: expiresAt } },
    data: { expiresAt },
  });
  return db.mediaAsset.findMany({ where: { id: { in: ids } }, include: withVariants });
}

/**
 * Announces files that are about to be uploaded. If they do not become part of an image until
 * `deleteAfter`, the cleanup deletes them.
 */
export async function announceFiles(
  db: DatabaseClient,
  storageKeys: string[],
  deleteAfter: Date,
): Promise<void> {
  await db.looseFile.createMany({
    data: storageKeys.map((storageKey) => ({ storageKey, deleteAfter })),
  });
}

/**
 * Records an image whose files were announced and then uploaded. When the same file is
 * already known, the existing asset is returned and `created` is false. The cleanup then
 * deletes the files that were uploaded in vain.
 */
export function registerMedia(
  db: DatabaseClient,
  {
    variants,
    ...media
  }: NewMediaAsset & { rotation?: number; variants: NewMediaVariant[] },
): Promise<{ asset: Media; created: boolean }> {
  return inTransaction(db, async (tx) => {
    const { sha256, role, expiresAt } = media;
    const { count } = await tx.mediaAsset.createMany({
      data: media,
      // Only the fingerprint may repeat. A repeated storage key is found below.
      skipDuplicates: true,
    });
    const where = { sha256_role: { sha256, role } };
    if (count === 0) {
      // Keep the image for as long as the most patient of its users needs it.
      await tx.mediaAsset.updateMany({
        where: {
          sha256,
          role,
          expiresAt: expiresAt ? { lt: expiresAt } : { not: null },
        },
        data: { expiresAt },
      });
    } else {
      const { id } = await tx.mediaAsset.findUniqueOrThrow({ where });
      await addVariants(tx, id, variants);
      await claimFiles(tx, [media, ...variants]);
    }
    const asset = await tx.mediaAsset.findUnique({ where, include: withVariants });
    if (!asset) throw new Error("Another image already uses this storage key");
    return { asset, created: count === 1 };
  });
}

/**
 * Turns an image. `variants` are the new smaller copies, which already show it turned. Their
 * files were announced and uploaded. The uploaded original stays exactly as it is.
 */
export function rotateMedia(
  db: DatabaseClient,
  id: string,
  rotation: number,
  variants: NewMediaVariant[],
): Promise<Media> {
  return inTransaction(db, async (tx) => {
    // Raising the version locks the recipes first, as every other change to them does.
    await tx.recipe.updateMany({
      where: { media: { some: { assetId: id } } },
      data: { version: { increment: 1 } },
    });
    const { count } = await tx.mediaAsset.updateMany({
      where: { id },
      data: { rotation },
    });
    if (count === 0) throw new RecordNotFoundError(`Image ${id} does not exist`);

    const before = await getMedia(tx, id);
    await tx.mediaVariant.deleteMany({ where: { assetId: id } });
    await announceFiles(
      tx,
      before.variants.map((variant) => variant.storageKey),
      new Date(),
    );
    await addVariants(tx, id, variants);
    await claimFiles(tx, variants);
    return getMedia(tx, id);
  });
}

/**
 * Gives images that nothing uses any more a last day, and lets those in use live on. Looking
 * for them, instead of noticing each removal, also covers recipes that were purged. An image in
 * a recipe that is still being typed on a device keeps the time that its form has asked for.
 */
export function scheduleUnusedMedia(db: DatabaseClient, expiresAt: Date): Promise<void> {
  return inTransaction(db, async (tx) => {
    await tx.mediaAsset.updateMany({
      where: { ...UNUSED, expiresAt: null },
      data: { expiresAt },
    });
    // A reviewed import names the photograph of its dish only inside its text.
    const reviewed = await tx.$queryRaw<{ id: string }[]>`
      SELECT DISTINCT draft.review->>'dishPhotoId' AS id
      FROM import_draft draft JOIN import_job job ON job.id = draft.job_id
      WHERE draft.status = 'PENDING_REVIEW' AND job.closed_at IS NULL
        AND draft.review->>'dishPhotoId' IS NOT NULL`;
    await tx.mediaAsset.updateMany({
      where: { id: { in: reviewed.map(({ id }) => id) }, expiresAt: { lt: expiresAt } },
      data: { expiresAt },
    });
    await tx.mediaAsset.updateMany({
      where: { recipes: { some: {} }, expiresAt: { not: null } },
      data: { expiresAt: null },
    });
  });
}

/** Lists temporary images whose time is over and that nothing uses. */
export function listExpiredMedia(db: DatabaseClient, now: Date): Promise<Media[]> {
  return db.mediaAsset.findMany({
    where: { ...UNUSED, expiresAt: { lte: now } },
    orderBy: { expiresAt: "asc" },
    include: withVariants,
  });
}

/** Deletes temporary images whose time is over and that nothing uses, and returns how many. */
export async function deleteExpiredMedia(db: DatabaseClient, now: Date): Promise<number> {
  let deleted = 0;
  for (const { id } of await listExpiredMedia(db, now)) {
    try {
      await deleteMedia(db, id, { expiredBefore: now });
      deleted += 1;
    } catch (error) {
      // Someone has begun to use it in this moment, so it stays.
      const isWanted =
        error instanceof MediaInUseError || error instanceof RecordNotFoundError;
      if (!isWanted) throw error;
    }
  }
  return deleted;
}

/**
 * Deletes the record of an image that no recipe or import uses, and returns the storage
 * keys of its files. They become loose files, which the cleanup deletes.
 */
export function deleteMedia(
  db: DatabaseClient,
  id: string,
  { expiredBefore }: { expiredBefore?: Date } = {},
): Promise<string[]> {
  return inTransaction(db, async (tx) => {
    const { storageKey, variants } = await getMedia(tx, id);
    try {
      // The database refuses this while anything refers to the image.
      const { count } = await tx.mediaAsset.deleteMany({
        where: { id, ...(expiredBefore && { expiresAt: { lte: expiredBefore } }) },
      });
      if (count === 0) throw new RecordNotFoundError(`Image ${id} is not expired`);
    } catch (error) {
      if (!isForeignKeyViolation(error)) throw error;
      throw new MediaInUseError(`Image ${id} is still in use`, { cause: error });
    }
    const keys = [storageKey, ...variants.map((variant) => variant.storageKey)];
    await announceFiles(tx, keys, new Date());
    return keys;
  });
}

/**
 * Passes every loose file whose time is over to `deleteFile`, and forgets it once that has
 * succeeded. Returns how many files were deleted. `onError` hears of each failure, and the
 * file is tried again the next time.
 */
export async function deleteLooseFiles(
  db: DatabaseClient,
  now: Date,
  deleteFile: (storageKey: string) => Promise<void>,
  onError: (error: unknown) => void,
): Promise<number> {
  const due = await db.looseFile.findMany({ where: { deleteAfter: { lte: now } } });
  let deleted = 0;
  for (const { storageKey } of due) {
    try {
      await inTransaction(db, async (tx) => {
        // Holds the row, so that no image can claim the file while it is being deleted.
        const { count } = await tx.looseFile.deleteMany({ where: { storageKey } });
        if (count === 0) return;
        await deleteFile(storageKey);
        deleted += 1;
      });
    } catch (error) {
      onError(error);
    }
  }
  return deleted;
}

async function addVariants(
  tx: Transaction,
  assetId: string,
  variants: NewMediaVariant[],
) {
  await tx.mediaVariant.createMany({
    data: variants.map((variant) => ({ ...variant, assetId })),
  });
}

/** From now on, the files belong to an image, and the cleanup leaves them alone. */
async function claimFiles(tx: Transaction, files: { storageKey: string }[]) {
  const { count } = await tx.looseFile.deleteMany({
    where: { storageKey: { in: files.map((file) => file.storageKey) } },
  });
  if (count !== files.length) {
    throw new Error("The files were not announced, or the cleanup has deleted them");
  }
}
