import { createHash, randomUUID } from "node:crypto";
import {
  announceFiles,
  type Database,
  deleteExpiredMedia,
  deleteLooseFiles,
  findMediaByFingerprint,
  getMedia,
  type Media,
  registerMedia,
  renewMedia,
  rotateMedia,
  scheduleUnusedMedia,
} from "@przepisy/database";
import type {
  NewMediaAsset,
  NewMediaVariant,
  PhotoRole,
  PhotoRotation,
} from "@przepisy/shared";
import { AppError } from "../lib/app-error";
import { createQueue } from "../lib/queue";
import type { FileStorage } from "../storage";
import { makeCopies, openImage } from "./images";
import { detectImageType, IMAGE_TYPES, type ImageType } from "./signature";

const DAY_MS = 24 * 60 * 60_000;
/**
 * How long a photograph stays that no recipe uses: one in an unfinished form, or one that was
 * removed from its recipe.
 */
const UNUSED_LIFETIME_MS = 30 * DAY_MS;
/** Longer than any upload to the storage can take. */
const UPLOAD_LIMIT_MS = 60 * 60_000;

const ORIGINAL_FOLDERS: Record<PhotoRole, string> = {
  ORIGINAL: "recipe-originals",
  DISH: "dishes",
};

/** The last day of a photograph that no recipe uses, counted from now. */
export const unusedUntil = () => new Date(Date.now() + UNUSED_LIFETIME_MS);

/** False also for a file that is not whole any more. */
export const isStored = (
  { storageKey, byteSize }: { storageKey: string; byteSize: number },
  storedFiles: ReadonlyMap<string, number>,
) => storedFiles.get(storageKey) === byteSize;

type StoredFile = { storageKey: string; data: Buffer };

export type PhotoService = ReturnType<typeof createPhotoService>;

/** Everything that happens to photographs. Routes only translate requests into calls. */
export function createPhotoService({
  client,
  storage,
  maxPixels,
}: {
  client: Database["client"];
  storage: FileStorage;
  maxPixels: number;
}) {
  // Decoding needs much memory, so there is one photograph at a time.
  const inQueue = createQueue();

  /** Uploads files that the cleanup deletes unless an image claims them. */
  async function store(files: StoredFile[]) {
    const keys = files.map((file) => file.storageKey);
    await announceFiles(client, keys, new Date(Date.now() + UPLOAD_LIMIT_MS));
    await Promise.all(files.map((file) => storage.put(file.storageKey, file.data)));
  }

  /** Makes the copies, and separates their files from what the database remembers. */
  async function prepareCopies(...image: Parameters<typeof makeCopies>) {
    const files: StoredFile[] = [];
    const variants: NewMediaVariant[] = [];
    for (const { data, ...copy } of await makeCopies(...image)) {
      const ending = copy.mimeType === "image/webp" ? "webp" : "jpg";
      const storageKey = `copies/${randomUUID()}-${copy.kind.toLowerCase()}.${ending}`;
      files.push({ storageKey, data });
      variants.push({ ...copy, storageKey, byteSize: data.length });
    }
    return { files, variants };
  }

  /** Checks and stores a file. The same file is stored once for each role. */
  async function add(
    file: Buffer,
    {
      role,
      origin,
      rotation = 0,
    }: Pick<NewMediaAsset, "role" | "origin"> & { rotation?: PhotoRotation },
    expiresAt: Date,
  ): Promise<Media> {
    const type = detectImageType(file);
    if (!type) throw new AppError("PHOTO_UNSUPPORTED", "Not a supported image");
    const sha256 = createHash("sha256").update(file).digest("hex");
    const find = () => findMediaByFingerprint(client, { sha256, role }, expiresAt);
    const known = await find();
    if (known) return known;

    return inQueue(async () => {
      // The same file may have been waiting in front of this one.
      const known = await find();
      if (known) return known;

      const image = await openImage(file, type, maxPixels);
      const { files, variants } = await prepareCopies(image, role, rotation);
      const storageKey = `${ORIGINAL_FOLDERS[role]}/${randomUUID()}.${IMAGE_TYPES[type]}`;
      await store([{ storageKey, data: file }, ...files]);
      const { asset } = await registerMedia(client, {
        role,
        origin,
        storageKey,
        sha256,
        mimeType: type,
        byteSize: file.length,
        width: image.width,
        height: image.height,
        rotation,
        expiresAt,
        variants,
      });
      return asset;
    });
  }

  return {
    upload: (file: Buffer, role: PhotoRole): Promise<Media> =>
      add(file, { role, origin: "UPLOADED" }, unusedUntil()),

    /** Stores an image that AI has made. It can only ever be the photograph of a dish. */
    addGenerated: (file: Buffer, expiresAt: Date): Promise<Media> =>
      add(file, { role: "DISH", origin: "GENERATED" }, expiresAt),

    /** Makes new copies from the original, which is only read. */
    rotate(id: string, rotation: PhotoRotation): Promise<Media> {
      return inQueue(async () => {
        const media = await getMedia(client, id);
        if (media.rotation === rotation) return media;
        const file = await storage.read(media.storageKey);
        const image = await openImage(file, media.mimeType as ImageType, maxPixels);
        const { files, variants } = await prepareCopies(image, media.role, rotation);
        await store(files);
        return rotateMedia(client, id, rotation, variants);
      });
    },

    /**
     * Stores a photograph from a backup, turned as it was. One that is there already stays as it
     * is, except that files which the storage has lost are put back.
     */
    async restore(
      file: Buffer,
      photo: Pick<NewMediaAsset, "role" | "origin"> & { rotation: PhotoRotation },
      storedFiles: ReadonlyMap<string, number>,
    ): Promise<Media> {
      const sha256 = createHash("sha256").update(file).digest("hex");
      const { role } = photo;
      const media = await findMediaByFingerprint(client, { sha256, role }, unusedUntil());
      if (!media) return add(file, photo, unusedUntil());
      if ([media, ...media.variants].every((copy) => isStored(copy, storedFiles))) {
        return media;
      }

      return inQueue(async () => {
        const image = await openImage(file, media.mimeType as ImageType, maxPixels);
        const rotation = media.rotation as PhotoRotation;
        const { files, variants } = await prepareCopies(image, media.role, rotation);
        if (!isStored(media, storedFiles)) await storage.put(media.storageKey, file);
        await store(files);
        return rotateMedia(client, media.id, rotation, variants);
      });
    },

    renew: (ids: string[]) => renewMedia(client, ids, unusedUntil()),

    get: (id: string) => getMedia(client, id),

    open: (storageKey: string) => storage.open(storageKey),

    /** The size of every stored file by its key. */
    storedFiles: () => storage.sizes(),

    /**
     * The large upright copy of an original for the recognition of recipes. It gives the
     * model a JPEG, whatever kind of file was uploaded.
     */
    async readForRecognition(id: string): Promise<{ data: Buffer; mimeType: string }> {
      const { variants } = await getMedia(client, id);
      const copy = variants.find((variant) => variant.kind === "RECOGNITION");
      if (!copy) throw new Error(`Image ${id} does not show an original recipe`);
      return { data: await storage.read(copy.storageKey), mimeType: copy.mimeType };
    },

    /**
     * Deletes photographs that no recipe has used for a while, and files that a failed upload
     * has left behind. It deletes only files that the database names, and never looks for
     * others, so a wrong or restored database cannot make it delete anything.
     */
    async cleanUp(onError: (error: unknown) => void, now = new Date()) {
      await scheduleUnusedMedia(client, new Date(now.getTime() + UNUSED_LIFETIME_MS));
      const photos = await deleteExpiredMedia(client, now);
      // Those just deleted have become loose files a moment after `now`.
      const until = new Date(Math.max(now.getTime(), Date.now()));
      const files = await deleteLooseFiles(
        client,
        until,
        (key) => storage.remove(key),
        onError,
      );
      return { photos, files };
    },
  };
}
