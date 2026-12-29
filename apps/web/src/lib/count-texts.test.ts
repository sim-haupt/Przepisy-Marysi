import { expect, it } from "vitest";
import {
  fileSizeText,
  minutesText,
  photoCountText,
  recipeCountText,
  timeLeftText,
} from "./count-texts";

it("counts recipes in correct Polish", () => {
  expect([0, 1, 2, 4, 5, 12, 22, 25].map(recipeCountText)).toEqual([
    "Brak przepisów",
    "1 przepis",
    "2 przepisy",
    "4 przepisy",
    "5 przepisów",
    "12 przepisów",
    "22 przepisy",
    "25 przepisów",
  ]);
});

it("counts days and photographs in correct Polish", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  const after = (days: number) => new Date(now + days * 86_400_000).toISOString();
  expect(
    [30, 21.2, 4, 1.1, 0.5, -1].map((days) => timeLeftText(after(days), now)),
  ).toEqual([
    "Zostało 30 dni na przywrócenie",
    "Zostały 22 dni na przywrócenie",
    "Zostały 4 dni na przywrócenie",
    "Zostały 2 dni na przywrócenie",
    "Został ostatni dzień na przywrócenie",
    "Został ostatni dzień na przywrócenie",
  ]);
  expect([0, 1, 3, 12].map(photoCountText)).toEqual([
    "Brak zdjęć",
    "1 zdjęcie",
    "3 zdjęcia",
    "12 zdjęć",
  ]);
});

it("rounds the size of a file", () => {
  expect([10, 340 * 1024 ** 2, 1.25 * 1024 ** 3].map(fileSizeText)).toEqual([
    "około 1 MB",
    "około 340 MB",
    "około 1,3 GB",
  ]);
});

it("counts minutes after a preposition", () => {
  expect([1, 2, 18].map(minutesText)).toEqual(["1 minuty", "2 minut", "18 minut"]);
});
