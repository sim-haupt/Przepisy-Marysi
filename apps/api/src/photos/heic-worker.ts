import { parentPort, workerData } from "node:worker_threads";
import libheifModule from "libheif-js/wasm-bundle.js";

/*
 * Decodes one HEIC photograph in a thread of its own. The decoder is WebAssembly, so a file
 * made to attack it finds only its own memory, and the API keeps answering meanwhile.
 *
 * Node.js runs this file as it is in development and tests. It can therefore not import other
 * files of the project.
 */

export type HeicRequest = { file: Uint8Array; maxPixels: number };

export type HeicResult =
  | {
      /** Four bytes for each pixel of the upright picture. */
      pixels: Uint8Array<ArrayBuffer>;
      width: number;
      height: number;
      /** The ICC profile. iPhones use more colours than ordinary pictures. */
      colorProfile: Uint8Array | null;
    }
  | { error: "damaged" | "too-large" };

async function decode({ file, maxPixels }: HeicRequest): Promise<HeicResult> {
  const libheif = await libheifModule;
  const images = new libheif.HeifDecoder().decode(file);
  const image = images.find((item) => item.is_primary()) ?? images[0];
  if (!image) return { error: "damaged" };

  // Known before the pixels are decoded.
  const [width, height] = [image.get_width(), image.get_height()];
  if (width * height > maxPixels) return { error: "too-large" };

  const buffer = new ArrayBuffer(width * height * 4);
  const data = new Uint8ClampedArray(buffer);
  const isDecoded = await new Promise<boolean>((resolve) =>
    image.display({ data, width, height }, (result) => resolve(result !== null)),
  );
  if (!isDecoded) return { error: "damaged" };

  const handle = typeof image.handle === "number" ? image.handle : image.handle.$$.ptr;
  const size = libheif._heif_image_handle_get_raw_color_profile_size(handle);
  let colorProfile: Uint8Array | null = null;
  if (size > 0) {
    const [error, target] = [libheif._malloc(16), libheif._malloc(size)];
    libheif._heif_image_handle_get_raw_color_profile(error, handle, target);
    colorProfile = libheif.HEAPU8.slice(target, target + size);
  }
  return { pixels: new Uint8Array(buffer), width, height, colorProfile };
}

const result = await decode(workerData as HeicRequest).catch((): HeicResult => ({
  error: "damaged",
}));
parentPort!.postMessage(result, "pixels" in result ? [result.pixels.buffer] : []);
