import { z } from "zod";

/** Removes spaces around a name and repeated spaces inside it. */
function tidyName(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ");
}

/**
 * The form in which names of categories and tags are compared. "Zupy", " zupy" and
 * "ZUPY" are the same name. Accents count, because "sad" and "sąd" are different words.
 */
export function normalizeName(name: string): string {
  return tidyName(name).toLocaleLowerCase("pl");
}

const labelNameSchema = z.string().transform(tidyName).pipe(z.string().min(1).max(60));

export const categoryNameSchema = labelNameSchema;
export const tagNameSchema = labelNameSchema;
