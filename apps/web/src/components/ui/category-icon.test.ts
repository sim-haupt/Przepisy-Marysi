import { expect, it } from "vitest";
import { categoryIcon } from "./category-icon";

it.each([
  ["Zupy", "category-soup"],
  ["Dania mięsne", "category-meat"],
  ["Ciasta", "category-cake"],
  ["Ciasteczka", "category-cookie"],
  ["ŚNIADANIA babci", "category-breakfast"],
  // The rules look at the beginning of a word.
  ["Włosos", "category-other"],
  ["Dania główne", "category-other"],
  ["Od cioci Krysi", "category-other"],
])("%s has the picture %s", (name, icon) => {
  expect(categoryIcon(name)).toBe(icon);
});
