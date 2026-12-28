import { createHash } from "node:crypto";
import { pipeline, Readable, Transform } from "node:stream";
import { type Database, type Media, readCookbook, type Recipe } from "@przepisy/database";
import type { BackupSummary, PhotoRotation } from "@przepisy/shared";
import yazl from "yazl";
import { isStored, type PhotoService } from "../photos/photo-service";
import { IMAGE_TYPES, type ImageType } from "../photos/signature";
import {
  type BackedUpPhoto,
  type BackedUpRecipe,
  createNames,
  FOLDERS,
  FORMAT,
  FORMAT_VERSION,
  type Manifest,
  PATHS,
} from "./format";
import {
  indexPage,
  type IndexEntry,
  type PagePhoto,
  readme,
  recipePage,
  titleOf,
} from "./pages";

/*
 * Writes a backup straight into the answer. All texts together are small and are in memory. The
 * photographs are not: each is read from the storage when its turn comes, and only as fast as the
 * browser takes it.
 *
 * Nothing is compressed, because photographs do not get smaller. So the size of the file is known
 * before it starts, and a browser notices when a download was cut off.
 */

type Source = { client: Database["client"]; photos: PhotoService };

type TextFile = { path: string; data: Buffer; recipe?: string };
type StoredFile = { path: string; storageKey: string; byteSize: number; sha256?: string };

type Contents = {
  createdAt: Date;
  counts: Manifest["counts"];
  texts: TextFile[];
  stored: StoredFile[];
};

async function collect({ client, photos }: Source): Promise<Contents> {
  // First, so that a photograph which is added in between does not count as missing.
  const { recipes, categories, tags } = await readCookbook(client);
  const sizes = await photos.storedFiles();
  const createdAt = new Date();

  const texts: TextFile[] = [];
  const stored: StoredFile[] = [];
  const placed = new Map<string, { photo: BackedUpPhoto; page: PagePhoto }>();
  const names = {
    recipes: createNames(),
    originals: createNames(),
    dishes: createNames(),
    views: createNames(),
  };
  let missingPhotographs = 0;

  /** A photograph that several recipes share is in the archive once. */
  function place(media: Media, recipeName: string) {
    const known = placed.get(media.id);
    if (known) return known;
    const isDish = media.role === "DISH";
    const add = (path: string, file: { storageKey: string; byteSize: number }) => {
      // Something else than what was uploaded cannot be a copy of it.
      if (!isStored(file, sizes)) return null;
      stored.push({ path, storageKey: file.storageKey, byteSize: file.byteSize });
      return path;
    };
    const ending = IMAGE_TYPES[media.mimeType as ImageType];
    const file = add(
      isDish
        ? `${FOLDERS.dishes}/${names.dishes(recipeName)}.${ending}`
        : `${FOLDERS.originals}/${names.originals(recipeName)}.${ending}`,
      media,
    );
    if (file) stored.at(-1)!.sha256 = media.sha256;
    else missingPhotographs += 1;
    const copy = media.variants.find(({ kind }) => kind === "DISPLAY");
    const view =
      copy &&
      add(
        `${FOLDERS.views}/${names.views(`${recipeName} ${isDish ? "potrawa" : "oryginal"}`)}.webp`,
        copy,
      );
    const result = {
      photo: {
        file,
        sha256: media.sha256,
        byteSize: media.byteSize,
        mimeType: media.mimeType as ImageType,
        width: media.width,
        height: media.height,
        rotation: media.rotation as PhotoRotation,
        origin: media.origin,
      },
      page: { view: view ?? null, file },
    };
    placed.set(media.id, result);
    return result;
  }

  const entries: Record<"active" | "trashed", IndexEntry[]> = { active: [], trashed: [] };
  for (const recipe of recipes) {
    const title = titleOf(recipe);
    const name = names.recipes(title);
    const dish = recipe.dishPhoto && place(recipe.dishPhoto, name);
    const originals = recipe.originalPhotos.map((photo) => place(photo, name));
    const data = toData(
      recipe,
      dish?.photo ?? null,
      originals.map(({ photo }) => photo),
    );
    const folder = recipe.deletedAt ? FOLDERS.trashPages : FOLDERS.pages;
    const path = `${folder}/${name}.html`;
    entries[recipe.deletedAt ? "trashed" : "active"].push({ title, path });
    const pages = {
      dish: dish?.page ?? null,
      originals: originals.map(({ page }) => page),
    };
    texts.push(
      { path, data: Buffer.from(recipePage(data, pages)) },
      { path: `${FOLDERS.data}/${name}.json`, data: json(data), recipe: title },
    );
  }

  const time = createdAt.toISOString();
  texts.unshift(
    { path: PATHS.readme, data: Buffer.from(readme(time, missingPhotographs)) },
    {
      path: PATHS.index,
      data: Buffer.from(indexPage(time, entries.active, entries.trashed)),
    },
    {
      path: PATHS.labels,
      data: json({
        categories: categories.map((category) => category.name),
        tags: tags.map((tag) => tag.name),
      }),
    },
  );
  return {
    createdAt,
    counts: {
      recipes: recipes.length,
      trashedRecipes: entries.trashed.length,
      photographs: placed.size - missingPhotographs,
      missingPhotographs,
      categories: categories.length,
      tags: tags.length,
    },
    texts,
    stored,
  };
}

const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

function toData(
  recipe: Recipe,
  dishPhoto: BackedUpPhoto | null,
  originalPhotos: BackedUpPhoto[],
): BackedUpRecipe {
  const lines = (rows: { id: string; text: string }[]) =>
    rows.map(({ id, text }) => ({ id, text }));
  return {
    id: recipe.id,
    status: recipe.status,
    name: recipe.name,
    isFavourite: recipe.isFavourite,
    createdAt: recipe.createdAt.toISOString(),
    updatedAt: recipe.updatedAt.toISOString(),
    deletedAt: recipe.deletedAt?.toISOString() ?? null,
    version: recipe.version,
    categories: recipe.categories.map(({ name }) => name),
    tags: recipe.tags.map(({ name }) => name),
    ingredientGroups: recipe.ingredientGroups.map(({ id, name, ingredients }) => ({
      id,
      name,
      ingredients: lines(ingredients),
    })),
    steps: lines(recipe.steps),
    tips: lines(recipe.tips),
    personalNotes: recipe.personalNotes,
    dishPhoto,
    originalPhotos,
  };
}

export async function summarizeBackup(source: Source): Promise<BackupSummary> {
  const { counts, texts, stored } = await collect(source);
  const { recipes, trashedRecipes, photographs, missingPhotographs } = counts;
  const byteSize =
    texts.reduce((sum, { data }) => sum + data.length, 0) +
    stored.reduce((sum, file) => sum + file.byteSize, 0);
  return { recipes, trashedRecipes, photographs, missingPhotographs, byteSize };
}

export type Backup = { fileName: string; byteSize: number; stream: Readable };

const FILE_DATE = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" });

/** `onDamaged` hears of a stored photograph that is not the uploaded one any more. */
export async function writeBackup(
  source: Source,
  onDamaged: (storageKey: string) => void,
): Promise<Backup> {
  const { createdAt, counts, texts, stored } = await collect(source);
  const zip = new yazl.ZipFile();
  const output = zip.outputStream as Transform;
  const options = { compress: false, mtime: createdAt };

  /** What is being read now, so that it can be stopped together with the download. */
  let current: Readable | undefined;
  output.once("close", () => current?.destroy());
  zip.on("error", (error: Error) => output.destroy(error));

  for (const { path, data } of texts) zip.addBuffer(data, path, options);

  const hashes = new Map(texts.map(({ path, data }) => [path, sha256(data)]));
  for (const { path, storageKey, byteSize, sha256: expected } of stored) {
    zip.addReadStreamLazy(path, { ...options, size: byteSize }, (give) => {
      source.photos.open(storageKey).then(
        ({ stream }) => {
          const hash = createHash("sha256");
          const hashed = new Transform({
            transform(chunk: Buffer, _encoding, done) {
              hash.update(chunk);
              done(null, chunk);
            },
            flush(done) {
              const actual = hash.digest("hex");
              hashes.set(path, actual);
              // The file is still the best that is left, so it goes into the backup as it is.
              // Restoring it compares the fingerprint and reports the damage.
              if (expected && actual !== expected) onDamaged(storageKey);
              done();
            },
          });
          current = stream;
          pipeline(stream, hashed, (error) => {
            if (error && !output.destroyed) zip.emit("error", error);
          });
          if (output.destroyed) stream.destroy();
          give(null, hashed);
        },
        (error: unknown) => give(error, hashedNothing),
      );
    });
  }

  // The last one, because it contains the fingerprints of all others. Its size is known before,
  // because every fingerprint has the same length.
  const manifest = (): Buffer =>
    json({
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      createdAt: createdAt.toISOString(),
      counts,
      files: [
        ...texts.map(({ path, data, recipe }) => ({
          path,
          byteSize: data.length,
          sha256: hashes.get(path) ?? NO_HASH,
          recipe,
        })),
        ...stored.map(({ path, byteSize }) => ({
          path,
          byteSize,
          sha256: hashes.get(path) ?? NO_HASH,
        })),
      ],
    } satisfies Manifest);
  zip.addReadStreamLazy(PATHS.manifest, { ...options, size: manifest().length }, (give) =>
    give(null, Readable.from([manifest()])),
  );

  const byteSize = await new Promise<number>((resolve) => {
    // The types of the library do not know the argument.
    const end = zip.end.bind(zip) as unknown as (onSize: (size: number) => void) => void;
    end(resolve);
  });
  return {
    fileName: `przepisy-marysi-kopia-${FILE_DATE.format(createdAt)}.zip`,
    byteSize,
    stream: output,
  };
}

const NO_HASH = "0".repeat(64);
const hashedNothing = Readable.from([]);
const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");
