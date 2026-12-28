import { expect, it } from "vitest";
import { recipeCountText } from "./label-texts";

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
