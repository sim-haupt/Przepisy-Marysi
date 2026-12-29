/**
 * Files that were just chosen on "Dodaj przepis", on their way to the page that collects them.
 * They are too large for the storage of the browser, and moving between pages keeps this memory.
 */
let picked: File[] = [];

export function handOverPhotos(files: File[]) {
  picked = files;
}

/** Gives the files once, so that coming back to the page does not add them again. */
export function takePickedPhotos(): File[] {
  const files = picked;
  picked = [];
  return files;
}
