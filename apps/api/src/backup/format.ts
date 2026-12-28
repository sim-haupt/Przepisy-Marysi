import {
  MAX_LABEL_LENGTH,
  mediaOriginSchema,
  photoRotationSchema,
  RECIPE_LIMITS,
  recipeStatusSchema,
} from "@przepisy/shared";
import { z } from "zod";
import { IMAGE_TYPES } from "../photos/signature";

/*
 * The shape of a backup. docs/BACKUPS.md describes it for people.
 *
 * Files that exist outside have to stay readable for many years. So never change what a version
 * means: raise FORMAT_VERSION for a new shape, and keep reading the older ones.
 */

export const FORMAT = "przepisy-marysi-backup";
export const FORMAT_VERSION = 1;

/* Names have neither accents nor capitals where a program reads them, because some programs for
 * ZIP files spoil them. */
export const PATHS = {
  readme: "CZYTAJ-TO-NAJPIERW.txt",
  index: "Spis-przepisow.html",
  manifest: "dane/manifest.json",
  labels: "dane/kategorie-i-tagi.json",
} as const;

export const FOLDERS = {
  data: "dane/przepisy",
  pages: "przepisy",
  trashPages: "kosz",
  originals: "zdjecia/oryginaly",
  dishes: "zdjecia/potrawy",
  /** Smaller upright copies for the pages. They are never restored. */
  views: "zdjecia/do-ogladania",
} as const;

const NAME = "[a-z0-9]+(?:-[a-z0-9]+)*";
const inFolder = (folder: string, ending: string) =>
  new RegExp(`^${folder}/${NAME}\\.(?:${ending})$`);

const PICTURES = Object.values(IMAGE_TYPES).join("|");

export const RECIPE_DATA = inFolder(FOLDERS.data, "json");
export const PHOTO_FILE = inFolder(
  `(?:${FOLDERS.originals}|${FOLDERS.dishes})`,
  PICTURES,
);

/** Every kind of file that a backup can contain. Anything else is refused. */
export const isKnownPath = (path: string): boolean =>
  (Object.values(PATHS) as string[]).includes(path) ||
  RECIPE_DATA.test(path) ||
  PHOTO_FILE.test(path) ||
  inFolder(FOLDERS.views, "webp").test(path) ||
  inFolder(`(?:${FOLDERS.pages}|${FOLDERS.trashPages})`, "html").test(path);

/** Zero cannot be stored in PostgreSQL, and nothing the app writes contains it. */
const text = (maxLength: number) =>
  z
    .string()
    .min(1)
    .max(maxLength)
    .refine((value) => value.trim() !== "" && !value.includes("\0"));
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const date = z.iso.datetime();
const label = text(MAX_LABEL_LENGTH);
const line = (maxLength: number) => z.object({ id: z.uuid(), text: text(maxLength) });

export const backedUpPhotoSchema = z.object({
  /** Null when the storage had lost the file already. */
  file: z.string().regex(PHOTO_FILE).nullable(),
  /** Fingerprint of the uploaded file. Restoring compares it. */
  sha256,
  byteSize: z.int().positive(),
  mimeType: z.enum(Object.keys(IMAGE_TYPES) as [keyof typeof IMAGE_TYPES]),
  width: z.int().positive(),
  height: z.int().positive(),
  /** Degrees clockwise by which the user has turned it. The file itself is not turned. */
  rotation: photoRotationSchema,
  origin: mediaOriginSchema,
});

export type BackedUpPhoto = z.infer<typeof backedUpPhotoSchema>;

/* More generous than the form where the database allows more, so that nothing is refused that the
 * cookbook has contained. */
export const backedUpRecipeSchema = z
  .object({
    id: z.uuid(),
    status: recipeStatusSchema,
    name: text(RECIPE_LIMITS.name).nullable(),
    isFavourite: z.boolean(),
    createdAt: date,
    updatedAt: date,
    /** When it was moved to the trash. Null for all others. */
    deletedAt: date.nullable(),
    version: z.int().positive().max(2_000_000_000),
    categories: z.array(label).max(1000),
    tags: z.array(label).max(1000),
    ingredientGroups: z
      .array(
        z.object({
          id: z.uuid(),
          name: text(RECIPE_LIMITS.groupName).nullable(),
          ingredients: z.array(line(RECIPE_LIMITS.ingredient)).max(1000),
        }),
      )
      .max(1000),
    steps: z.array(line(RECIPE_LIMITS.step)).max(1000),
    tips: z.array(line(RECIPE_LIMITS.tip)).max(1000),
    personalNotes: text(RECIPE_LIMITS.personalNotes).nullable(),
    dishPhoto: backedUpPhotoSchema.nullable(),
    originalPhotos: z.array(backedUpPhotoSchema).max(1000),
  })
  // What the database demands. Checked here, because one bad recipe would stop all others there.
  .refine(
    ({ status, name, ingredientGroups, steps }) =>
      status === "DRAFT" ||
      (name !== null &&
        steps.length > 0 &&
        ingredientGroups.some(({ ingredients }) => ingredients.length > 0)),
    { message: "A published recipe must be complete" },
  );

export type BackedUpRecipe = z.infer<typeof backedUpRecipeSchema>;

/** All categories and tags in their order, also those without recipes. */
export const backedUpLabelsSchema = z.object({
  categories: z.array(label).max(10_000),
  tags: z.array(label).max(10_000),
});

const count = z.int().min(0);

export const manifestSchema = z.object({
  format: z.literal(FORMAT),
  formatVersion: z.literal(FORMAT_VERSION),
  createdAt: date,
  counts: z.object({
    recipes: count,
    /** Those of them that were in the trash. */
    trashedRecipes: count,
    photographs: count,
    /** Photographs whose files the storage had lost. */
    missingPhotographs: count,
    categories: count,
    tags: count,
  }),
  /** Every other file of the archive. */
  files: z
    .array(
      z.object({
        path: z.string().min(1).max(300),
        byteSize: count,
        sha256,
        /** The name of the recipe, for the file with its data. */
        recipe: z.string().max(RECIPE_LIMITS.name).optional(),
      }),
    )
    .max(200_000),
});

export type Manifest = z.infer<typeof manifestSchema>;

/** Read before the rest, which a newer version may have changed. */
export const manifestVersionSchema = z.object({
  format: z.literal(FORMAT),
  formatVersion: z.int().positive(),
});

/** Gives each file a readable name that no other one has: "sernik-babci-zosi", then "…-2". */
export function createNames() {
  const taken = new Set<string>();
  return (title: string): string => {
    const words = title
      .toLocaleLowerCase("pl")
      .replaceAll("ł", "l")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 60)
      .replace(/^-|-$/g, "");
    const base = words || "przepis";
    let name = base;
    for (let number = 2; taken.has(name); number++) name = `${base}-${number}`;
    taken.add(name);
    return name;
  };
}
