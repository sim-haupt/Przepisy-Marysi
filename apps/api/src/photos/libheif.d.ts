/** The parts of libheif-js that heic-worker.ts uses. The package has no types for them. */
declare module "libheif-js/wasm-bundle.js" {
  interface HeifImage {
    /** Address of the image inside the memory of the module. */
    handle: number | { $$: { ptr: number } };
    is_primary(): boolean;
    /** Size of the upright picture. */
    get_width(): number;
    get_height(): number;
    display(
      target: { data: Uint8ClampedArray; width: number; height: number },
      done: (result: { data: Uint8ClampedArray } | null) => void,
    ): void;
  }
  interface LibHeif {
    HeifDecoder: new () => { decode(file: Uint8Array): HeifImage[] };
    HEAPU8: Uint8Array;
    _malloc(size: number): number;
    _heif_image_handle_get_raw_color_profile_size(handle: number): number;
    _heif_image_handle_get_raw_color_profile(
      error: number,
      handle: number,
      target: number,
    ): void;
  }
  const libheif: LibHeif | Promise<LibHeif>;
  export default libheif;
}
