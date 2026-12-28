import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cardSize, makeCopies, openImage, pageSize } from "../src/photos/images";
import { detectImageType } from "../src/photos/signature";

const MANY = 100_000_000;
/** 300 x 400 pixels when upright, in the colours of an iPhone, with a red corner. */
const iphone = readFileSync(new URL("./images/iphone.heic", import.meta.url));

/** A picture whose top left quarter is red and whose rest is white. */
const picture = (width: number, height: number) => {
  const red = {
    create: {
      width: width / 2,
      height: height / 2,
      channels: 3 as const,
      background: "red",
    },
  };
  return sharp({ create: { width, height, channels: 3, background: "white" } }).composite(
    [{ input: red, left: 0, top: 0 }],
  );
};

async function colorAt(image: Buffer, x: number, y: number) {
  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const at = (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * 3;
  return [...data.subarray(at, at + 3)];
}
const isRed = ([r, g, b]: number[]) => r! > 200 && g! < 60 && b! < 60;

describe("detectImageType", () => {
  it("knows the supported kinds by their content", async () => {
    const small = picture(8, 8);
    expect(detectImageType(await small.clone().jpeg().toBuffer())).toBe("image/jpeg");
    expect(detectImageType(await small.clone().png().toBuffer())).toBe("image/png");
    expect(detectImageType(await small.clone().webp().toBuffer())).toBe("image/webp");
    expect(detectImageType(iphone)).toBe("image/heic");
    const heif = Buffer.from(iphone);
    heif.write("mif1", 8, "latin1");
    expect(detectImageType(heif)).toBe("image/heif");
  });

  it("refuses everything else", async () => {
    const avif = await picture(16, 16).avif().toBuffer();
    const others = [avif, await picture(8, 8).gif().toBuffer(), Buffer.alloc(0)];
    for (const text of ["<svg xmlns='http://www.w3.org/2000/svg'/>", "%PDF-1.7", "ÿ"]) {
      others.push(Buffer.from(text));
    }
    for (const file of others) expect(detectImageType(file)).toBeNull();
  });
});

describe("sizes", () => {
  it("shrink pages, but keep the text of very long pictures readable", () => {
    expect(pageSize(4000, 3000, 2400)).toEqual({ width: 2400, height: 1800 });
    expect(pageSize(800, 600, 2400)).toEqual({ width: 800, height: 600 });
    expect(pageSize(1080, 9000, 2400)).toEqual({ width: 1080, height: 9000 });
    expect(pageSize(1080, 40_000, 2400)).toEqual({ width: 432, height: 16_000 });
    expect(pageSize(1, 60_000, 640)).toMatchObject({ width: 1 });
  });

  it("give cards of 4:3 without enlarging", () => {
    expect(cardSize(4000, 3000, 960)).toEqual({ width: 960, height: 720 });
    expect(cardSize(3000, 4000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(cardSize(400, 100, 960)).toEqual({ width: 133, height: 100 });
  });
});

describe("makeCopies", () => {
  it("makes upright copies of a photograph taken sideways", async () => {
    // Orientation 6: the top of the scene is on the right side of the file.
    const file = await picture(1600, 1200)
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const image = await openImage(file, "image/jpeg", MANY);
    expect(image).toMatchObject({ width: 1200, height: 1600 });

    const copies = await makeCopies(image, "ORIGINAL", 0);
    expect(copies.map(({ kind, width, height }) => [kind, width, height])).toEqual([
      ["THUMBNAIL", 480, 640],
      ["DISPLAY", 1200, 1600],
      ["RECOGNITION", 1200, 1600],
    ]);
    for (const { data } of copies) {
      expect(isRed(await colorAt(data, 0.75, 0.25))).toBe(true);
      expect(isRed(await colorAt(data, 0.25, 0.25))).toBe(false);
      const { orientation, exif } = await sharp(data).metadata();
      expect(orientation).toBeUndefined();
      // The place where a photograph was taken stays in the original.
      expect(exif).toBeUndefined();
    }

    const turned = await makeCopies(image, "ORIGINAL", 90);
    expect(turned[1]).toMatchObject({
      width: 1600,
      height: 1200,
      mimeType: "image/webp",
    });
    expect(isRed(await colorAt(turned[1]!.data, 0.75, 0.75))).toBe(true);
  });

  it("cuts dishes to 4:3 in all sizes", async () => {
    const file = await picture(2000, 3000).jpeg().toBuffer();
    const copies = await makeCopies(await openImage(file, "image/jpeg", MANY), "DISH", 0);
    expect(copies.map(({ kind, width, height }) => [kind, width, height])).toEqual([
      ["THUMBNAIL", 480, 360],
      ["CARD", 960, 720],
      ["DISPLAY", 1600, 1200],
    ]);
  });

  it("puts transparent pictures on white", async () => {
    const file = await sharp({
      create: { width: 40, height: 40, channels: 4, background: "#00000000" },
    })
      .png()
      .toBuffer();
    const [copy] = await makeCopies(await openImage(file, "image/png", MANY), "DISH", 0);
    expect(await colorAt(copy!.data, 0.5, 0.5)).toEqual([255, 255, 255]);
  });

  it("converts an iPhone photograph with its orientation and colours", async () => {
    const image = await openImage(iphone, "image/heic", MANY);
    expect(image).toMatchObject({ width: 300, height: 400 });
    const copies = await makeCopies(image, "ORIGINAL", 0);
    const recognition = copies.find((copy) => copy.kind === "RECOGNITION")!;
    expect(recognition).toMatchObject({
      mimeType: "image/jpeg",
      width: 300,
      height: 400,
    });
    // The corner is (200, 50, 50) in Display P3. Without its profile, it would stay so.
    const [r, g, b] = await colorAt(recognition.data, 0.9, 0.1);
    expect(Math.abs(r! - 218)).toBeLessThan(6);
    expect(Math.abs(g! - 24)).toBeLessThan(8);
    expect(Math.abs(b! - 40)).toBeLessThan(8);
  });
});

describe("openImage", () => {
  it("refuses too many pixels before it decodes them", async () => {
    const jpeg = await picture(400, 300).jpeg().toBuffer();
    for (const [file, type] of [
      [jpeg, "image/jpeg"],
      [iphone, "image/heic"],
    ] as const) {
      await expect(openImage(file, type, 100_000)).rejects.toMatchObject({
        code: "PHOTO_DIMENSIONS_TOO_LARGE",
      });
    }
  });

  it("refuses damaged files", async () => {
    const jpeg = await picture(400, 300).jpeg().toBuffer();
    const half = (file: Buffer) => file.subarray(0, file.length / 2);
    const open = async (file: Buffer, type: "image/jpeg" | "image/heic") =>
      makeCopies(await openImage(file, type, MANY), "ORIGINAL", 0);
    for (const attempt of [
      () => open(half(jpeg), "image/jpeg"),
      () => open(jpeg.subarray(0, 20), "image/jpeg"),
      () => open(half(iphone), "image/heic"),
      () => open(iphone.subarray(0, 40), "image/heic"),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: "PHOTO_DAMAGED" });
    }
  });
});
