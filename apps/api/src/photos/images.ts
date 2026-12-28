import type { MediaVariantKind, PhotoRole, PhotoRotation } from "@przepisy/shared";
import sharp, { type OutputInfo, type Sharp } from "sharp";
import { AppError } from "../lib/app-error";
import { convertHeic } from "./heic";
import type { ImageType } from "./signature";

// The library can read many more formats. Files reach only the readers that are needed.
sharp.block({ operation: ["VipsForeignLoad"] });
sharp.unblock({
  operation: [
    "VipsForeignLoadJpegBuffer",
    "VipsForeignLoadPngBuffer",
    "VipsForeignLoadWebpBuffer",
  ],
});
// Every photograph is different, so remembering them would only cost memory.
sharp.cache(false);

/** The longest side of any copy. A HEIC file is not kept larger than this while it is read. */
const MAX_COPY_LENGTH = 3000;
/** WebP allows no more. */
const MAX_WEBP_SIDE = 16_000;

/** An uploaded image that has been checked, ready to make copies of. */
export type OpenedImage = {
  data: Buffer;
  /** Size of the upright picture. */
  width: number;
  height: number;
};

/** Checks an image and refuses it before its pixels are decoded, if there are too many. */
export async function openImage(
  file: Buffer,
  type: ImageType,
  maxPixels: number,
): Promise<OpenedImage> {
  if (type === "image/heic" || type === "image/heif") {
    const { png, width, height } = await convertHeic(file, {
      maxPixels,
      maxLength: MAX_COPY_LENGTH,
    });
    return { data: png, width, height };
  }
  const { autoOrient } = await sharp(file, { limitInputPixels: false })
    .metadata()
    .catch(refuseDamaged);
  if (autoOrient.width * autoOrient.height > maxPixels) {
    throw new AppError("PHOTO_DIMENSIONS_TOO_LARGE", "The image has too many pixels");
  }
  return { data: file, ...autoOrient };
}

export type Copy = {
  kind: MediaVariantKind;
  data: Buffer;
  mimeType: "image/webp" | "image/jpeg";
  width: number;
  height: number;
};

/** Makes the smaller copies of an image, upright and turned by `rotation`. */
export async function makeCopies(
  image: OpenedImage,
  role: PhotoRole,
  rotation: PhotoRotation,
): Promise<Copy[]> {
  const isTurned = rotation % 180 !== 0;
  const width = isTurned ? image.height : image.width;
  const height = isTurned ? image.width : image.height;
  const upright = () => {
    // Damage in a part of the file is an error, but small faults of some cameras are not.
    const picture = sharp(image.data, { failOn: "error" }).autoOrient();
    return (rotation === 0 ? picture : picture.rotate(rotation))
      .flatten({ background: "white" })
      .toColourspace("srgb");
  };

  const copies: Copy[] = [];
  const add = async (kind: MediaVariantKind, picture: Sharp, type: "webp" | "jpeg") => {
    const { data, info }: { data: Buffer; info: OutputInfo } = await picture
      .toBuffer({ resolveWithObject: true })
      .catch(refuseDamaged);
    copies.push({
      kind,
      data,
      mimeType: `image/${type}`,
      width: info.width,
      height: info.height,
    });
  };

  if (role === "DISH") {
    for (const [kind, target, quality] of DISH_COPIES) {
      const size = cardSize(width, height, target);
      const picture = upright().resize({ ...size, fit: "cover" });
      await add(kind, picture.webp({ quality }), "webp");
    }
    return copies;
  }
  const page = (length: number) =>
    upright().resize({ ...pageSize(width, height, length), fit: "fill" });
  await add("THUMBNAIL", page(640).webp({ quality: 80 }), "webp");
  // Thin pencil lines and yellowed paper suffer first, so these copies are large and hardly
  // compressed.
  const display = page(2400).webp({ quality: 88, smartSubsample: true });
  await add("DISPLAY", display, "webp");
  const recognition = page(MAX_COPY_LENGTH).jpeg({
    quality: 92,
    chromaSubsampling: "4:4:4",
  });
  await add("RECOGNITION", recognition, "jpeg");
  return copies;
}

const DISH_COPIES = [
  ["THUMBNAIL", 480, 78],
  ["CARD", 960, 80],
  ["DISPLAY", 1600, 82],
] as const;

/** The middle of a dish in 4:3, as cards and the page of a recipe show it. Never enlarged. */
export function cardSize(width: number, height: number, target: number) {
  const available = Math.min(width, Math.floor((height * 4) / 3));
  const cardWidth = Math.max(Math.min(target, available), 1);
  return { width: cardWidth, height: Math.max(Math.round((cardWidth * 3) / 4), 1) };
}

/**
 * The size of a whole page whose longer side has `length` pixels. A very long picture, such
 * as a screenshot, becomes longer, because its text would be too narrow to read. Never
 * enlarged.
 */
export function pageSize(width: number, height: number, length: number) {
  const [long, short] = [Math.max(width, height), Math.min(width, height)];
  const wanted = Math.max(length / long, length / 2 / short);
  const scale = Math.min(wanted, 1, MAX_WEBP_SIDE / long);
  return {
    width: Math.max(Math.round(width * scale), 1),
    height: Math.max(Math.round(height * scale), 1),
  };
}

function refuseDamaged(cause: unknown): never {
  throw new AppError("PHOTO_DAMAGED", "The image cannot be decoded", { cause });
}
