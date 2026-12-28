import { useEffect, useState } from "react";
import { renewPhotos } from "./photos";
import { photoIds, type RecipeForm, updatePhotos, withoutPhotos } from "./recipe-form";

/**
 * Photographs that no recipe uses are deleted after a while. This starts the time again when an
 * unfinished form opens, and takes those out that are gone. Returns whether there were any.
 */
export function useStoredPhotos(
  initial: RecipeForm,
  setForm: (change: (form: RecipeForm) => RecipeForm) => void,
): boolean {
  const [hasLost, setHasLost] = useState(false);
  const [firstIds] = useState(() => photoIds(initial));
  // The setters of React never change.
  const [change] = useState(() => setForm);
  useEffect(() => {
    if (firstIds.length === 0) return;
    const stop = new AbortController();
    renewPhotos(firstIds, stop.signal).then(
      (stored) => {
        const found = new Set(stored.map((photo) => photo.id));
        const missing = new Set(firstIds.filter((id) => !found.has(id)));
        change((form) => withoutPhotos(updatePhotos(form, stored), missing));
        setHasLost(missing.size > 0);
      },
      // Without a connection the form works as before, and saving reports what is wrong.
      () => undefined,
    );
    return () => stop.abort();
  }, [firstIds, change]);
  return hasLost;
}

export const LOST_PHOTOS =
  "Niektórych zdjęć już nie ma, bo przepis długo czekał na zapisanie. Dodaj je jeszcze raz.";
