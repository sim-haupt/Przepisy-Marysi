import type { NewMediaAsset } from "@przepisy/shared";
import { isForeignKeyViolation, MediaInUseError, RecordNotFoundError } from "./errors";
import type { MediaAsset } from "./generated/client";
import { type DatabaseClient, inTransaction } from "./transaction";

/**
 * Records an image that was uploaded to object storage. When the same file is already
 * known, the existing asset is returned and `created` is false: the caller then deletes
 * the object it has just uploaded.
 */
export function registerMedia(
  db: DatabaseClient,
  media: NewMediaAsset,
): Promise<{ asset: MediaAsset; created: boolean }> {
  return inTransaction(db, async (tx) => {
    const { sha256, expiresAt } = media;
    const { count } = await tx.mediaAsset.createMany({
      data: media,
      // Only the fingerprint may repeat. A repeated storage key is found below.
      skipDuplicates: true,
    });
    if (count === 0) {
      // Keep the image for as long as the most patient of its users needs it.
      await tx.mediaAsset.updateMany({
        where: {
          sha256,
          expiresAt: expiresAt ? { lt: expiresAt } : { not: null },
        },
        data: { expiresAt },
      });
    }
    const asset = await tx.mediaAsset.findUnique({ where: { sha256 } });
    if (!asset) throw new Error("Another image already uses this storage key");
    return { asset, created: count === 1 };
  });
}

/** Lists temporary images whose time is over and that nothing uses. */
export function listExpiredMedia(db: DatabaseClient, now: Date): Promise<MediaAsset[]> {
  return db.mediaAsset.findMany({
    where: {
      expiresAt: { lte: now },
      recipes: { none: {} },
      importJobs: { none: {} },
      importDrafts: { none: {} },
    },
    orderBy: { expiresAt: "asc" },
  });
}

/**
 * Deletes the record of an image that no recipe or import uses, and returns the storage
 * keys of its files. The caller deletes the files after the transaction has committed.
 */
export function deleteMedia(db: DatabaseClient, id: string): Promise<string[]> {
  return inTransaction(db, async (tx) => {
    const asset = await tx.mediaAsset.findUnique({
      where: { id },
      include: { variants: true },
    });
    if (!asset) throw new RecordNotFoundError(`Image ${id} does not exist`);
    try {
      // The database refuses this while anything refers to the image.
      await tx.mediaAsset.delete({ where: { id } });
    } catch (error) {
      if (!isForeignKeyViolation(error)) throw error;
      throw new MediaInUseError(`Image ${id} is still in use`, { cause: error });
    }
    return [asset.storageKey, ...asset.variants.map((variant) => variant.storageKey)];
  });
}
