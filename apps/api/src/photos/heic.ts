import { crc32, deflateSync } from "node:zlib";
import { Worker } from "node:worker_threads";
import sharp from "sharp";
import { AppError } from "../lib/app-error";
import type { HeicRequest, HeicResult } from "./heic-worker";

const TIME_LIMIT_MS = 60_000;

/** The build puts the compiled worker beside the server. */
const WORKER = new URL(
  import.meta.url.endsWith(".ts") ? "./heic-worker.ts" : "./heic-worker.js",
  import.meta.url,
);

/**
 * Turns a HEIC photograph into an upright PNG without losses, at most `maxLength` pixels long.
 * The installed image library cannot read HEIC, because its codec is patented.
 */
export async function convertHeic(
  file: Buffer,
  { maxPixels, maxLength }: { maxPixels: number; maxLength: number },
): Promise<{ png: Buffer; width: number; height: number }> {
  const decoded = await runWorker({ file, maxPixels });
  if ("error" in decoded) {
    throw decoded.error === "too-large"
      ? new AppError("PHOTO_DIMENSIONS_TOO_LARGE", "The HEIC image has too many pixels")
      : new AppError("PHOTO_DAMAGED", "The HEIC image cannot be decoded");
  }
  const { pixels, width, height, colorProfile } = decoded;
  const png = await sharp(pixels, { raw: { width, height, channels: 4 } })
    .resize({
      width: maxLength,
      height: maxLength,
      fit: "inside",
      withoutEnlargement: true,
    })
    .png({ compressionLevel: 1 })
    .toBuffer();
  return {
    png: colorProfile ? withColorProfile(png, colorProfile) : png,
    width,
    height,
  };
}

function runWorker(request: HeicRequest): Promise<HeicResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER, {
      workerData: request,
      stdout: true,
      stderr: true,
    });
    const timer = setTimeout(() => finish({ error: "damaged" }), TIME_LIMIT_MS);
    function finish(result: HeicResult) {
      clearTimeout(timer);
      void worker.terminate();
      resolve(result);
    }
    worker.once("message", finish);
    // Too little memory, or an error in the decoder that it could not catch.
    worker.once("error", (error: Error) => {
      clearTimeout(timer);
      reject(error);
    });
    worker.once("exit", () => finish({ error: "damaged" }));
  });
}

/** Position after the signature and the header of a PNG, where the profile belongs. */
const AFTER_HEADER = 8 + 25;

/** Raw pixels cannot say which colours they mean, so the profile goes into the PNG. */
function withColorProfile(png: Buffer, profile: Uint8Array): Buffer {
  // Name, end of the name, and the only compression method that exists.
  const content = Buffer.concat([Buffer.from("iCCPphoto\0\0"), deflateSync(profile)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(content.length - 4);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(content));
  return Buffer.concat([
    png.subarray(0, AFTER_HEADER),
    length,
    content,
    checksum,
    png.subarray(AFTER_HEADER),
  ]);
}
