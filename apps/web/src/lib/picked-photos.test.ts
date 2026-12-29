import { beforeEach, expect, test } from "vitest";
import { handOverPhotos, readPhotoSource, takePickedPhotos } from "./picked-photos";

beforeEach(() => localStorage.clear());

test("hands chosen files over exactly once", () => {
  const files = [new File(["1"], "strona-1.jpg"), new File(["2"], "strona-2.jpg")];
  handOverPhotos(files, "gallery");
  expect(takePickedPhotos()).toEqual(files);
  expect(takePickedPhotos()).toEqual([]);
});

test("remembers the way that was chosen last", () => {
  expect(readPhotoSource()).toBe("gallery");
  handOverPhotos([], "camera");
  expect(readPhotoSource()).toBe("camera");
  handOverPhotos([], "gallery");
  expect(readPhotoSource()).toBe("gallery");
});
