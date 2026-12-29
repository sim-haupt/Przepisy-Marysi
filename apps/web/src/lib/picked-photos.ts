/** The way that was chosen on "Dodaj przepis". The page with the photographs then offers only this one. */
export type PhotoSource = "camera" | "gallery";

const STORAGE_KEY = "photo-source";

/**
 * Files that were just chosen on "Dodaj przepis", on their way to the page that collects them.
 * They are too large for the storage of the browser, and moving between pages keeps this memory.
 */
let picked: File[] = [];

export function handOverPhotos(files: File[], source: PhotoSource) {
  picked = files;
  try {
    localStorage.setItem(STORAGE_KEY, source);
  } catch {
    // Storage is blocked. The page then offers the gallery, which can do both on most phones.
  }
}

/** Gives the files once, so that coming back to the page does not add them again. */
export function takePickedPhotos(): File[] {
  const files = picked;
  picked = [];
  return files;
}

/** Also after a reload, and when photographs have waited on the device. */
export function readPhotoSource(): PhotoSource {
  try {
    return localStorage.getItem(STORAGE_KEY) === "camera" ? "camera" : "gallery";
  } catch {
    return "gallery";
  }
}
