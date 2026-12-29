import { expect, it } from "vitest";
import { categoryEmoji } from "./category-emoji";

it.each([
  ["Zupy", "🥣"],
  ["Dania mięsne", "🍗"],
  ["Dania główne", "🍛"],
  ["Pierogi i kluski", "🥟"],
  ["Ciasta", "🍰"],
  ["Ciasteczka", "🍪"],
  ["ŚNIADANIA babci", "🍳"],
  // The rules look at the beginning of a word.
  ["Włosos", "🍴"],
  ["Inne", "🍴"],
  ["Od cioci Krysi", "🍴"],
])("%s has the emoji %s", (name, emoji) => {
  expect(categoryEmoji(name)).toBe(emoji);
});
