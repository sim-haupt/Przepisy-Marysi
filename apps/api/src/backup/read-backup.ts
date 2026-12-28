import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";
import type { BackupProblem, BackupRefusal, PhotoRole } from "@przepisy/shared";
import * as yauzl from "yauzl";
import type { z } from "zod";
import { detectImageType } from "../photos/signature";
import {
  type BackedUpPhoto,
  type BackedUpRecipe,
  backedUpLabelsSchema,
  backedUpRecipeSchema,
  FORMAT_VERSION,
  isKnownPath,
  type Manifest,
  manifestSchema,
  manifestVersionSchema,
  PATHS,
  PHOTO_FILE,
  RECIPE_DATA,
} from "./format";

/*
 * Reads a file that claims to be a backup. Nothing in it is trusted, not even when the app has
 * written it, because it was outside.
 *
 * - Nothing is ever unpacked to the disk. Names inside the archive only find entries in it.
 * - Every size is checked before and while something is read.
 * - The pages (HTML) are not read at all. Recipes come only from the data, as plain text.
 *
 * What makes the whole file doubtful refuses it. Damage in a single recipe or photograph is
 * reported instead, because this may be the only copy that is left of the others.
 */

/** The file cannot be used. */
export class BackupRefusedError extends Error {
  override name = "BackupRefusedError";

  constructor(
    readonly reason: BackupRefusal,
    cause?: unknown,
  ) {
    super(`The backup was refused: ${reason}`, { cause });
  }
}

const refuse = (reason: BackupRefusal, cause?: unknown): never => {
  throw new BackupRefusedError(reason, cause);
};

const MB = 1024 * 1024;
const MAX_ENTRIES = 200_000;
const MAX_MANIFEST_BYTES = 64 * MB;
/** Many times what the longest recipe can have. */
const MAX_TEXT_BYTES = 16 * MB;
/** All recipes are in memory together. */
const MAX_ALL_TEXTS_BYTES = 256 * MB;

/** What computers add when someone unpacks a backup and packs it again. */
const CLUTTER = /(?:^|\/)(?:__MACOSX\/.*|\._[^/]*|\.DS_Store|Thumbs\.db|desktop\.ini)$/i;

/** `role` and fingerprint, as the cookbook tells photographs apart. */
export const photoKey = (role: PhotoRole, { sha256 }: { sha256: string }) =>
  `${role} ${sha256}`;

export type CheckedPhoto = { role: PhotoRole; photo: BackedUpPhoto };

export type CheckedBackup = {
  createdAt: string;
  recipes: BackedUpRecipe[];
  labels: { categories: string[]; tags: string[] };
  /** The photographs that can be brought back, by `photoKey`. */
  photos: Map<string, CheckedPhoto>;
  problems: BackupProblem[];
  readPhoto(photo: BackedUpPhoto): Promise<Buffer>;
  close(): void;
};

export async function readBackup(
  file: string,
  {
    maxPhotoBytes,
    onProgress,
    signal,
  }: {
    maxPhotoBytes: number;
    /** From 0 to 1. */
    onProgress: (progress: number) => void;
    signal: AbortSignal;
  },
): Promise<CheckedBackup> {
  const zip = await openZip(file);
  try {
    const entries = await listEntries(zip);
    const read = (path: string, maxBytes: number) => {
      const entry = entries.get(path);
      if (!entry) throw new Error(`${path} is missing`);
      return readEntry(zip, entry, maxBytes);
    };

    const manifest = await readManifest(read);
    const listed = new Map(manifest.files.map((entry) => [entry.path, entry]));
    checkManifest(manifest, listed, entries);

    /** Returns the content of a file only if it is what the manifest describes. */
    async function readVerified(path: string, maxBytes: number): Promise<Buffer> {
      const data = await read(path, maxBytes);
      const expected = listed.get(path);
      if (data.length !== expected?.byteSize || sha256(data) !== expected.sha256) {
        throw new Error(`${path} is not what the manifest describes`);
      }
      return data;
    }

    const problems: BackupProblem[] = [];
    const recipes: BackedUpRecipe[] = [];
    let textBytes = 0;
    for (const { path, recipe } of manifest.files) {
      if (!RECIPE_DATA.test(path)) continue;
      signal.throwIfAborted();
      try {
        const data = await readVerified(path, MAX_TEXT_BYTES);
        textBytes += data.length;
        recipes.push(parse(backedUpRecipeSchema, data));
      } catch {
        problems.push({ kind: "recipe-damaged", recipe: recipe ?? nameIn(path) });
      }
      if (textBytes > MAX_ALL_TEXTS_BYTES) refuse("too-large");
    }

    let labels: CheckedBackup["labels"] = { categories: [], tags: [] };
    try {
      labels = parse(
        backedUpLabelsSchema,
        await readVerified(PATHS.labels, MAX_TEXT_BYTES),
      );
    } catch {
      problems.push({ kind: "labels-damaged", recipe: null });
    }

    // One photograph can belong to several recipes.
    const wanted = new Map<string, CheckedPhoto & { recipes: Set<string> }>();
    for (const recipe of recipes) {
      const all = [
        ...(recipe.dishPhoto ? [{ role: "DISH" as const, photo: recipe.dishPhoto }] : []),
        ...recipe.originalPhotos.map((photo) => ({ role: "ORIGINAL" as const, photo })),
      ];
      for (const { role, photo } of all) {
        const key = photoKey(role, photo);
        const known = wanted.get(key) ?? { role, photo, recipes: new Set() };
        known.recipes.add(recipe.name ?? "");
        wanted.set(key, known);
      }
    }

    const readPhoto = async ({ file, sha256: expected, mimeType }: BackedUpPhoto) => {
      if (file === null) throw new Error("The backup does not contain this photograph");
      const data = await readVerified(file, maxPhotoBytes);
      if (sha256(data) !== expected || detectImageType(data) !== mimeType) {
        throw new Error(`${file} is not the photograph of the recipe`);
      }
      return data;
    };
    const photos = new Map<string, CheckedPhoto>();
    let checked = 0;
    for (const [key, { role, photo, recipes }] of wanted) {
      signal.throwIfAborted();
      const kind =
        photo.file === null
          ? "photo-not-in-backup"
          : !entries.has(photo.file)
            ? "photo-missing"
            : await readPhoto(photo).then(
                () => null,
                () => "photo-damaged" as const,
              );
      if (kind) recipes.forEach((recipe) => problems.push({ kind, recipe }));
      else photos.set(key, { role, photo });
      onProgress(++checked / wanted.size);
    }

    return {
      createdAt: manifest.createdAt,
      recipes,
      labels,
      photos,
      problems,
      readPhoto,
      close: () => zip.close(),
    };
  } catch (error) {
    zip.close();
    throw error;
  }
}

async function openZip(file: string): Promise<yauzl.ZipFile> {
  try {
    return await yauzl.openPromise(file, {
      autoClose: false,
      lazyEntries: true,
      strictFileNames: true,
      validateEntrySizes: true,
    });
  } catch (error) {
    // A file that starts like an archive and has no end was cut off.
    return refuse((await startsLikeZip(file)) ? "damaged" : "not-a-backup", error);
  }
}

async function startsLikeZip(file: string): Promise<boolean> {
  const { open } = await import("node:fs/promises");
  const handle = await open(file);
  try {
    const { buffer } = await handle.read(Buffer.alloc(4), 0, 4, 0);
    return buffer.equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  } finally {
    await handle.close();
  }
}

const FILE_TYPE = 0o170000;
const REGULAR_FILE = 0o100000;

/** The files of the archive by their names, without a folder around all of them. */
async function listEntries(zip: yauzl.ZipFile): Promise<Map<string, yauzl.Entry>> {
  if (zip.entryCount > MAX_ENTRIES) refuse("too-large");
  const all: yauzl.Entry[] = [];
  let compressed = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName.endsWith("/") || CLUTTER.test(entry.fileName)) continue;
      const type = (entry.externalFileAttributes >>> 16) & FILE_TYPE;
      if (entry.isEncrypted() || (type !== 0 && type !== REGULAR_FILE)) refuse("unsafe");
      compressed += entry.compressedSize;
      all.push(entry);
    }
  } catch (error) {
    if (error instanceof BackupRefusedError) throw error;
    // The library refuses names that lead out of the archive.
    const isName = /fileName|absolute path|relative path/.test((error as Error).message);
    refuse(isName ? "unsafe" : "damaged", error);
  }
  // Entries that lie over each other, to make a small file unpack into a huge one.
  if (compressed > zip.fileSize) refuse("unsafe");

  // Safari unpacks a download by itself, and packing it again puts a folder around everything.
  const folders = all.flatMap(({ fileName }) => {
    const end = `/${PATHS.manifest}`;
    if (fileName === PATHS.manifest) return "";
    return fileName.endsWith(end) ? fileName.slice(0, 1 - end.length) : [];
  });
  const [folder] = folders;
  if (folder === undefined) return refuse("not-a-backup");
  if (folders.length > 1 || folder.split("/").length > 2) refuse("unexpected-file");

  const entries = new Map<string, yauzl.Entry>();
  for (const entry of all) {
    const path = entry.fileName.slice(folder.length);
    const isInside = entry.fileName.startsWith(folder);
    if (!isInside || !isKnownPath(path) || entries.has(path)) refuse("unexpected-file");
    entries.set(path, entry);
  }
  return entries;
}

/** Reads a whole file of the archive, and stops as soon as it is longer than it may be. */
async function readEntry(
  zip: yauzl.ZipFile,
  entry: yauzl.Entry,
  maxBytes: number,
): Promise<Buffer> {
  if (entry.uncompressedSize > maxBytes)
    throw new Error(`${entry.fileName} is too large`);
  const stream = await zip.openReadStreamPromise(entry);
  const parts: Buffer[] = [];
  let length = 0;
  for await (const part of stream) {
    length += (part as Buffer).length;
    if (length > maxBytes) throw new Error(`${entry.fileName} is too large`);
    parts.push(part as Buffer);
  }
  const data = Buffer.concat(parts);
  if (crc32(data) !== entry.crc32) throw new Error(`${entry.fileName} is damaged`);
  return data;
}

async function readManifest(
  read: (path: string, maxBytes: number) => Promise<Buffer>,
): Promise<Manifest> {
  let data: Buffer;
  try {
    data = await read(PATHS.manifest, MAX_MANIFEST_BYTES);
  } catch (error) {
    return refuse("damaged", error);
  }
  let content: unknown;
  try {
    content = JSON.parse(decode(data));
  } catch (error) {
    return refuse("invalid-manifest", error);
  }
  const version = manifestVersionSchema.safeParse(content).data?.formatVersion;
  if (version !== undefined && version > FORMAT_VERSION) refuse("newer-version");
  const manifest = manifestSchema.safeParse(content);
  return manifest.success ? manifest.data : refuse("invalid-manifest", manifest.error);
}

/** Compares the manifest with itself and with the archive. */
function checkManifest(
  { files, counts }: Manifest,
  listed: Map<string, Manifest["files"][number]>,
  entries: Map<string, yauzl.Entry>,
) {
  const count = (kind: RegExp) => files.filter(({ path }) => kind.test(path)).length;
  if (
    listed.size !== files.length ||
    files.some(({ path }) => path === PATHS.manifest || !isKnownPath(path)) ||
    count(RECIPE_DATA) !== counts.recipes ||
    counts.trashedRecipes > counts.recipes ||
    count(PHOTO_FILE) !== counts.photographs
  ) {
    refuse("invalid-manifest");
  }
  for (const path of entries.keys()) {
    if (path !== PATHS.manifest && !listed.has(path)) refuse("unexpected-file");
  }
}

const decode = (data: Buffer) => new TextDecoder("utf-8", { fatal: true }).decode(data);

function parse<T extends z.ZodType>(schema: T, data: Buffer): z.output<T> {
  return schema.parse(JSON.parse(decode(data)));
}

const nameIn = (path: string) => /([^/]+)\.json$/.exec(path)?.[1] ?? path;

const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");
