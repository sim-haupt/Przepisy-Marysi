import { randomUUID } from "node:crypto";
import { mkdtemp, open, rm, statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type BackupRecipe,
  compareWithCookbook,
  type Comparison,
  type Database,
  findMediaByFiles,
  readCookbook,
  restoreRecipes,
} from "@przepisy/database";
import {
  type BackupReport,
  RECIPE_LIMITS,
  type Restoration,
  type SimilarChoice,
} from "@przepisy/shared";
import { AppError } from "../lib/app-error";
import { isStored, type PhotoService } from "../photos/photo-service";
import type { BackedUpPhoto, BackedUpRecipe } from "./format";
import { titleOf } from "./pages";
import {
  BackupRefusedError,
  type CheckedBackup,
  type CheckedPhoto,
  photoKey,
  readBackup,
} from "./read-backup";

/*
 * Brings recipes back from an uploaded backup, one file at a time:
 *
 * 1. The file arrives in parts and lies in a temporary folder.
 * 2. It is checked completely and compared with the cookbook. Nothing changes.
 * 3. When the user has agreed, the photographs are stored. Nobody can see them yet, and they would
 *    be deleted after 30 days like any other photograph without a recipe.
 * 4. All recipes are written in one transaction. Until it succeeds, none of them exists.
 *
 * The state is in memory, like the file it belongs to: neither survives a restart of the API.
 * After one, the user chooses the file again. Recipes that did arrive are then recognized.
 */

/** A file that nobody has continued with for this long is deleted. */
const IDLE_MS = 24 * 60 * 60_000;
/** Stays free on the disk for everything else. */
const RESERVE_BYTES = 200 * 1024 * 1024;

type Current = {
  id: string;
  folder: string;
  file: string;
  byteSize: number;
  state: Restoration["state"];
  stop: AbortController;
  /** The check or the restoration that is going on. */
  work: Promise<void>;
  /** The parts are written one after the other. */
  writing: Promise<unknown>;
  idle: NodeJS.Timeout;
  backup?: CheckedBackup;
  comparisons: Comparison[];
};

export type RestorationService = ReturnType<typeof createRestorationService>;

export function createRestorationService({
  client,
  photos,
  maxBytes,
  maxPhotoBytes,
  onError,
}: {
  client: Database["client"];
  photos: PhotoService;
  maxBytes: number;
  maxPhotoBytes: number;
  onError: (error: unknown) => void;
}) {
  let current: Current | null = null;

  const show = ({ id, state }: Current): Restoration => ({ id, state });

  /** The restoration with this id, or an error that makes the web app start again. */
  function get(id: string): Current {
    if (current?.id === id) return current;
    throw new AppError("RESTORATION_LOST", `Restoration ${id} does not exist`);
  }

  function rest(job: Current) {
    clearTimeout(job.idle);
    job.idle = setTimeout(() => void forget(job).catch(onError), IDLE_MS).unref();
  }

  async function forget(job: Current) {
    if (current === job) current = null;
    clearTimeout(job.idle);
    job.stop.abort();
    await Promise.allSettled([job.work, job.writing]);
    job.backup?.close();
    await rm(job.folder, { recursive: true, force: true });
  }

  /** Recipes are only added, never while others are: that would hide what belongs to what. */
  function assertNotRestoring() {
    if (current?.state.step !== "restoring") return;
    throw new AppError("RESTORATION_RUNNING", "Recipes are being restored");
  }

  async function begin(byteSize: number): Promise<Restoration> {
    assertNotRestoring();
    if (byteSize > maxBytes) {
      throw new AppError("BACKUP_TOO_LARGE", "The file is larger than allowed");
    }
    if (current) await forget(current);
    const disk = await statfs(tmpdir());
    if (disk.bavail * disk.bsize < byteSize + RESERVE_BYTES) {
      throw new AppError("BACKUP_NO_SPACE", "The disk has no room for the file");
    }
    const folder = await mkdtemp(join(tmpdir(), "przepisy-restoration-"));
    const job: Current = {
      id: randomUUID(),
      folder,
      file: join(folder, "backup.zip"),
      byteSize,
      state: { step: "uploading", byteSize, received: 0 },
      stop: new AbortController(),
      work: Promise.resolve(),
      writing: Promise.resolve(),
      idle: setTimeout(() => undefined, 0),
      comparisons: [],
    };
    // Another request was faster.
    if (current) {
      await rm(folder, { recursive: true, force: true });
      throw new AppError("RESTORATION_RUNNING", "Another file is arriving");
    }
    current = job;
    rest(job);
    return show(job);
  }

  function upload(id: string, offset: number, part: Buffer): Promise<Restoration> {
    const job = get(id);
    const written = job.writing.then(async () => {
      const { state } = job;
      // The answer to the last part got lost, and it was sent again.
      if (offset + part.length <= job.byteSize && state.step !== "uploading") {
        return show(job);
      }
      if (state.step !== "uploading") throw lost(job);
      if (offset + part.length <= state.received) return show(job);
      if (offset !== state.received || offset + part.length > job.byteSize) {
        throw lost(job);
      }
      job.stop.signal.throwIfAborted();
      const file = await open(job.file, offset === 0 ? "w" : "r+");
      try {
        await file.write(part, 0, part.length, offset);
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code !== "ENOSPC") throw cause;
        throw new AppError("BACKUP_NO_SPACE", "The disk is full", { cause });
      } finally {
        await file.close();
      }
      const received = offset + part.length;
      job.state = { ...state, received };
      rest(job);
      if (received === job.byteSize) job.work = check(job);
      return show(job);
    });
    job.writing = written.catch(() => undefined);
    return written;
  }

  const lost = ({ id, state }: Current) =>
    new AppError("RESTORATION_LOST", `Restoration ${id} is ${state.step}`);

  /** Never rejects: the state says what has happened. */
  async function check(job: Current): Promise<void> {
    job.state = { step: "checking", progress: 0 };
    try {
      const backup = await readBackup(job.file, {
        maxPhotoBytes,
        signal: job.stop.signal,
        onProgress: (progress) => (job.state = { step: "checking", progress }),
      });
      job.backup = backup;
      const { recipes: cookbook } = await readCookbook(client);
      const recipes = backup.recipes.map((recipe) => toRecipe(recipe, (photo) => photo));
      job.comparisons = await compareWithCookbook(cookbook, recipes);
      const report = await describe(backup, job.comparisons);
      job.stop.signal.throwIfAborted();
      job.state = { step: "ready", report };
    } catch (error) {
      if (job.stop.signal.aborted) return;
      const isRefused = error instanceof BackupRefusedError;
      if (!isRefused) onError(error);
      job.state = { step: "refused", reason: isRefused ? error.reason : "interrupted" };
    }
    rest(job);
  }

  async function describe(
    { createdAt, recipes, photos: checked, problems }: CheckedBackup,
    comparisons: Comparison[],
  ): Promise<BackupReport> {
    const count = (kind: Comparison) => comparisons.filter((c) => c === kind).length;
    return {
      createdAt,
      recipes: recipes.length,
      trashedRecipes: recipes.filter(({ deletedAt }) => deletedAt).length,
      photographs: checked.size,
      alreadyPresent: count("present"),
      newRecipes: count("new"),
      similar: recipes.filter((_, i) => comparisons[i] === "similar").map(titleOf),
      photographsToRepair: (await findIncomplete([...checked.values()])).size,
      problems,
    };
  }

  /** Photographs that the cookbook knows, but whose files the storage has lost. */
  async function findIncomplete(checked: CheckedPhoto[]): Promise<Set<string>> {
    const known = await findMediaByFiles(
      client,
      checked.map(({ role, photo }) => ({ role, sha256: photo.sha256 })),
    );
    if (known.length === 0) return new Set();
    const stored = await photos.storedFiles();
    return new Set(
      known
        .filter((media) =>
          [media, ...media.variants].some((file) => !isStored(file, stored)),
        )
        .map((media) => photoKey(media.role, media)),
    );
  }

  function start(id: string, similar: SimilarChoice): Restoration {
    const job = get(id);
    const { state, backup } = job;
    // The request was repeated.
    if (state.step === "restoring" || state.step === "done") return show(job);
    if ((state.step !== "ready" && state.step !== "failed") || !backup) throw lost(job);
    job.state = { step: "restoring", progress: 0 };
    clearTimeout(job.idle);
    job.work = restore(job, backup, state.report, similar);
    return show(job);
  }

  /** Never rejects: the state says what has happened. */
  async function restore(
    job: Current,
    backup: CheckedBackup,
    report: BackupReport,
    similar: SimilarChoice,
  ): Promise<void> {
    try {
      const chosen = backup.recipes.flatMap((recipe, index) => {
        const comparison = job.comparisons[index];
        if (comparison === "new") return [recipe];
        if (comparison !== "similar" || similar === "skip") return [];
        return [{ ...recipe, name: recipe.name && markAsCopy(recipe.name) }];
      });
      const incomplete = await findIncomplete([...backup.photos.values()]);
      const wanted = new Set(incomplete);
      for (const { dishPhoto, originalPhotos } of chosen) {
        if (dishPhoto) wanted.add(photoKey("DISH", dishPhoto));
        originalPhotos.forEach((photo) => wanted.add(photoKey("ORIGINAL", photo)));
      }

      const stored = await photos.storedFiles();
      const ids = new Map<string, string>();
      let done = 0;
      for (const key of wanted) {
        job.stop.signal.throwIfAborted();
        const checked = backup.photos.get(key);
        const id = checked && (await restorePhoto(backup, checked, stored));
        if (id) ids.set(key, id);
        job.state = { step: "restoring", progress: ++done / wanted.size };
      }

      job.stop.signal.throwIfAborted();
      const recipes = chosen.map((recipe) =>
        toRecipe(recipe, (photo, role) => ids.get(photoKey(role, photo)) ?? null),
      );
      await restoreRecipes(client, { recipes, ...backup.labels });

      const isUnreadable = (key: string) => backup.photos.has(key) && !ids.has(key);
      job.state = {
        step: "done",
        result: {
          recipes: recipes.length,
          trashedRecipes: recipes.filter(({ isInTrash }) => isInTrash).length,
          skipped: backup.recipes.length - recipes.length,
          photographs: new Set(
            recipes.flatMap(({ dishPhoto, originalPhotos }) => [
              ...(dishPhoto ? [dishPhoto] : []),
              ...originalPhotos,
            ]),
          ).size,
          repairedPhotographs: [...incomplete].filter((key) => ids.has(key)).length,
          unreadablePhotographs: chosen
            .filter(
              ({ dishPhoto, originalPhotos }) =>
                (dishPhoto && isUnreadable(photoKey("DISH", dishPhoto))) ||
                originalPhotos.some((photo) => isUnreadable(photoKey("ORIGINAL", photo))),
            )
            .map(titleOf),
        },
      };
      // The result stays until the user has seen it. The file is not needed any more.
      backup.close();
      job.backup = undefined;
      await rm(job.file, { force: true });
    } catch (error) {
      if (job.state.step === "done") return onError(error);
      if (!job.stop.signal.aborted) onError(error);
      job.state = { step: "failed", report };
    } finally {
      rest(job);
    }
  }

  /** Null for a file that no program can show. The recipe comes back without it. */
  async function restorePhoto(
    backup: CheckedBackup,
    { role, photo }: CheckedPhoto,
    stored: ReadonlyMap<string, number>,
  ): Promise<string | null> {
    const file = await backup.readPhoto(photo);
    try {
      const { origin, rotation } = photo;
      return (await photos.restore(file, { role, origin, rotation }, stored)).id;
    } catch (error) {
      if (error instanceof AppError && error.code.startsWith("PHOTO_")) return null;
      throw error;
    }
  }

  return {
    current: (): Restoration | null => current && show(current),
    begin,
    upload,
    start,
    async end(id: string): Promise<void> {
      assertNotRestoring();
      if (current?.id === id) await forget(current);
    },
    /** Stops at once. Recipes that are not in the cookbook by then do not appear. */
    async stop() {
      if (current) await forget(current);
    },
  };
}

const COPY_MARK = " (z kopii)";

/** Tells a restored recipe from the present one with the same name. */
const markAsCopy = (name: string) =>
  name.slice(0, RECIPE_LIMITS.name - COPY_MARK.length).trimEnd() + COPY_MARK;

function toRecipe<Photo>(
  {
    deletedAt,
    createdAt,
    updatedAt,
    dishPhoto,
    originalPhotos,
    ...recipe
  }: BackedUpRecipe,
  toPhoto: (photo: BackedUpPhoto, role: "DISH" | "ORIGINAL") => Photo | null,
): BackupRecipe<Photo> {
  return {
    ...recipe,
    createdAt: new Date(createdAt),
    updatedAt: new Date(updatedAt),
    isInTrash: deletedAt !== null,
    dishPhoto: dishPhoto && toPhoto(dishPhoto, "DISH"),
    originalPhotos: originalPhotos.flatMap((photo) => toPhoto(photo, "ORIGINAL") ?? []),
  };
}
