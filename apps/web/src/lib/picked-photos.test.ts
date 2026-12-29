import { expect, test } from "vitest";
import { handOverPhotos, takePickedPhotos } from "./picked-photos";

test("hands chosen files over exactly once", () => {
  const files = [new File(["1"], "strona-1.jpg"), new File(["2"], "strona-2.jpg")];
  handOverPhotos(files);
  expect(takePickedPhotos()).toEqual(files);
  expect(takePickedPhotos()).toEqual([]);
});
