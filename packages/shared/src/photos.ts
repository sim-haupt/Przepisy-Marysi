import { z } from "zod";
import { defineEndpoint } from "./contract";
import { photoRoleSchema } from "./media";

/** The most photographs that one original recipe can have. */
export const MAX_ORIGINAL_PHOTOS = 30;

export const photoRotationSchema = z.union([
  z.literal(0),
  z.literal(90),
  z.literal(180),
  z.literal(270),
]);

/** Degrees clockwise. */
export type PhotoRotation = z.infer<typeof photoRotationSchema>;

/**
 * A stored photograph. All addresses are paths of the API and answer only authorized devices.
 * The address of an image never shows anything else later: a turned photograph gets new ones.
 */
export const photoSchema = z.object({
  id: z.uuid(),
  role: photoRoleSchema,
  rotation: photoRotationSchema,
  /** Upright copies for the screen, the smallest first. */
  images: z.array(z.object({ url: z.string(), width: z.int(), height: z.int() })).min(1),
  /** The uploaded file, exactly as it was. */
  originalUrl: z.string(),
});

export type Photo = z.infer<typeof photoSchema>;

const photoIdSchema = z.object({ id: z.uuid() });

/**
 * The body of this request is the file itself, which `defineEndpoint` cannot describe. The
 * same file can be sent again after a lost answer, and is stored once.
 */
export const photoUpload = {
  path: "/photos",
  query: z.object({ role: photoRoleSchema }),
  response: photoSchema,
} as const;

/**
 * Asks which photographs of an unfinished form still exist, and keeps them for longer. Those
 * that are missing in the answer are gone.
 */
export const renewPhotosEndpoint = defineEndpoint({
  method: "POST",
  path: "/photos/renew",
  body: z.object({ ids: z.array(z.uuid()).max(MAX_ORIGINAL_PHOTOS + 1) }),
  response: z.object({ photos: z.array(photoSchema) }),
});

/** Turns a photograph in every recipe that shows it. The uploaded file stays as it is. */
export const rotatePhotoEndpoint = defineEndpoint({
  method: "PUT",
  path: "/photos/:id/rotation",
  params: photoIdSchema,
  body: z.object({ rotation: photoRotationSchema }),
  response: photoSchema,
});

/** Not a JSON answer. `Photo` contains the finished addresses. */
export const photoImage = {
  path: "/photos/:id/images/:imageId",
  params: photoIdSchema.extend({ imageId: z.uuid() }),
} as const;

export const photoOriginal = {
  path: "/photos/:id/original",
  params: photoIdSchema,
} as const;
