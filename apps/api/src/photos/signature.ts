/** The kinds of images that can be uploaded, with the ending of their file names. */
export const IMAGE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
} as const;

export type ImageType = keyof typeof IMAGE_TYPES;

/* Kinds of HEIF files with HEVC pictures. AVIF uses the same container and is not supported. */
const HEIC_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx"]);
const HEIF_BRANDS = new Set(["mif1", "msf1"]);

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

/**
 * Reads the kind of an image from the beginning of the file. The name and the type that a
 * browser sends can be wrong, and are not trusted. Null for everything else.
 */
export function detectImageType(file: Buffer): ImageType | null {
  if (file.subarray(0, JPEG.length).equals(JPEG)) return "image/jpeg";
  if (file.subarray(0, PNG.length).equals(PNG)) return "image/png";
  const text = (start: number, end: number) => file.toString("latin1", start, end);
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(4, 8) === "ftyp") {
    const size = Math.min(file.readUInt32BE(0), file.length, 512);
    if (HEIC_BRANDS.has(text(8, 12))) return "image/heic";
    if (!HEIF_BRANDS.has(text(8, 12))) return null;
    for (let at = 16; at + 4 <= size; at += 4) {
      if (HEIC_BRANDS.has(text(at, at + 4))) return "image/heif";
    }
  }
  return null;
}
