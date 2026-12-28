import { z } from "zod";
import { defineEndpoint } from "./contract";

/* Copies of the whole cookbook that the user keeps, and bringing recipes back from one. */

const countSchema = z.int().min(0);

/** What a copy would contain now. Asked for before the download, so that problems are seen. */
export const backupEndpoint = defineEndpoint({
  method: "GET",
  path: "/backup",
  response: z.object({
    recipes: countSchema,
    /** Those of them that are in the trash. */
    trashedRecipes: countSchema,
    photographs: countSchema,
    /** Photographs whose files are gone from the storage. The copy cannot contain them. */
    missingPhotographs: countSchema,
    /** About as large as the file will be. */
    byteSize: countSchema,
  }),
});

export type BackupSummary = z.infer<typeof backupEndpoint.response>;

/** The ZIP file. Not a JSON answer. */
export const backupFile = { path: "/backup/file" } as const;

/** Why a file cannot be used at all. Nothing was changed. */
export const backupRefusalSchema = z.enum([
  /** Not a ZIP file, or one without the description of a copy. */
  "not-a-backup",
  /** Cut off or changed on the way. */
  "damaged",
  /** Written by a newer version of the app. */
  "newer-version",
  /** Its description does not make sense. */
  "invalid-manifest",
  /** Contains addresses that lead out of the archive, links or encrypted files. */
  "unsafe",
  /** Contains something that does not belong into a copy. */
  "unexpected-file",
  "too-large",
  /** The check could not be finished, for example because the database was away. */
  "interrupted",
]);

export type BackupRefusal = z.infer<typeof backupRefusalSchema>;

/** Something in the copy that cannot be brought back. Everything else can. */
export const backupProblemSchema = z.object({
  kind: z.enum([
    "recipe-damaged",
    "photo-damaged",
    "photo-missing",
    /** Its file was already gone when the copy was made. */
    "photo-not-in-backup",
    /** The list of categories and tags. Recipes carry their own names of both. */
    "labels-damaged",
  ]),
  /** The recipe concerned. Null for the list of labels. */
  recipe: z.string().nullable(),
});

export type BackupProblem = z.infer<typeof backupProblemSchema>;

export const backupReportSchema = z.object({
  /** When the copy was made. */
  createdAt: z.iso.datetime(),
  /** Readable recipes, with those of the trash. */
  recipes: countSchema,
  trashedRecipes: countSchema,
  photographs: countSchema,
  /** Recipes that are in the cookbook already, exactly the same. */
  alreadyPresent: countSchema,
  /** Recipes that are neither present nor similar to one. */
  newRecipes: countSchema,
  /** Names of recipes that resemble one in the cookbook but differ from it. */
  similar: z.array(z.string()),
  /** Photographs of the cookbook whose files are gone and which the copy can replace. */
  photographsToRepair: countSchema,
  problems: z.array(backupProblemSchema),
});

export type BackupReport = z.infer<typeof backupReportSchema>;

export const similarChoiceSchema = z.enum([
  /** The cookbook stays as it is. */
  "skip",
  /** They are added beside the present ones, with another name. */
  "add",
]);

/** What to do with recipes that resemble one in the cookbook. None is ever overwritten. */
export type SimilarChoice = z.infer<typeof similarChoiceSchema>;

export const restorationResultSchema = z.object({
  recipes: countSchema,
  trashedRecipes: countSchema,
  skipped: countSchema,
  photographs: countSchema,
  repairedPhotographs: countSchema,
  /** Names of recipes that came back without a photograph, because it cannot be read. */
  unreadablePhotographs: z.array(z.string()),
});

const progressSchema = z.number().min(0).max(1);

export const restorationSchema = z.object({
  id: z.uuid(),
  state: z.discriminatedUnion("step", [
    z.object({
      step: z.literal("uploading"),
      byteSize: countSchema,
      received: countSchema,
    }),
    z.object({ step: z.literal("checking"), progress: progressSchema }),
    z.object({ step: z.literal("refused"), reason: backupRefusalSchema }),
    z.object({ step: z.literal("ready"), report: backupReportSchema }),
    z.object({ step: z.literal("restoring"), progress: progressSchema }),
    /** Nothing in the cookbook has changed. It can be started again. */
    z.object({ step: z.literal("failed"), report: backupReportSchema }),
    z.object({ step: z.literal("done"), result: restorationResultSchema }),
  ]),
});

export type Restoration = z.infer<typeof restorationSchema>;

const params = z.object({ id: z.uuid() });

/** The copy that is being uploaded, checked or restored. There is one at a time. */
export const restorationEndpoint = defineEndpoint({
  method: "GET",
  path: "/restoration",
  response: z.object({ restoration: restorationSchema.nullable() }),
});

/** Announces a file. It takes the place of an earlier one that was not restored. */
export const beginRestorationEndpoint = defineEndpoint({
  method: "POST",
  path: "/restoration",
  body: z.object({ byteSize: z.int().positive() }),
  response: restorationSchema,
});

/**
 * How much of the file one request carries. Small, so that a weak connection can repeat it. The
 * last part starts the check.
 */
export const RESTORATION_PART_BYTES = 4 * 1024 * 1024;

/** The body is a part of the file itself. A part that has arrived already does no harm. */
export const restorationUpload = {
  path: "/restoration/:id/file",
  params,
  query: z.object({ offset: z.coerce.number<string | number>().int().min(0) }),
  response: restorationSchema,
} as const;

export const startRestorationEndpoint = defineEndpoint({
  method: "POST",
  path: "/restoration/:id/start",
  params,
  body: z.object({ similar: similarChoiceSchema }),
  response: restorationSchema,
});

/** Forgets the file, or the result. Refused while recipes are being restored. */
export const endRestorationEndpoint = defineEndpoint({
  method: "DELETE",
  path: "/restoration/:id",
  params,
  response: z.object({ id: z.uuid() }),
});
