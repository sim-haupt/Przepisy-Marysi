import { z } from "zod";

/** What a photograph shows: a prepared dish, or an original recipe such as a notebook page. */
export const photoRoleSchema = z.enum(["DISH", "ORIGINAL"]);

export type PhotoRole = z.infer<typeof photoRoleSchema>;

const fileSchema = z.object({
  /** The key of the file in private object storage. Never a public address. */
  storageKey: z.string().min(1).max(1024),
  mimeType: z.string().regex(/^image\/[a-z0-9.+-]+$/),
  byteSize: z.int().positive().max(2_147_483_647),
  width: z.int().positive().max(100_000),
  height: z.int().positive().max(100_000),
});

export const mediaOriginSchema = z.enum(["UPLOADED", "GENERATED"]);
export const mediaVariantKindSchema = z.enum([
  "THUMBNAIL",
  "CARD",
  "DISPLAY",
  "RECOGNITION",
]);

export type MediaVariantKind = z.infer<typeof mediaVariantKindSchema>;

export const newMediaAssetSchema = fileSchema.extend({
  role: photoRoleSchema,
  /** Internal provenance: a photograph, or an image made by AI. */
  origin: mediaOriginSchema,
  /** SHA-256 of the file, in lowercase hex. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** When an image that no recipe uses may be removed. Null for a permanent image. */
  expiresAt: z.date().nullable(),
});

export type NewMediaAsset = z.infer<typeof newMediaAssetSchema>;

export const newMediaVariantSchema = fileSchema.extend({ kind: mediaVariantKindSchema });

export type NewMediaVariant = z.infer<typeof newMediaVariantSchema>;
