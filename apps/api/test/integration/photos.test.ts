import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRecipe, createSetupToken, getMedia } from "@przepisy/database";
import { content, useTestDatabase } from "@przepisy/database/testing";
import { type Photo, photoSchema, recipeDetailsSchema } from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app";
import { createPhotoService, type PhotoService } from "../../src/photos/photo-service";
import { useTestStorage } from "./test-storage";

/* Real uploads, through the API, into a real S3-compatible storage. */

const db = useTestDatabase();
const storage = useTestStorage();
const ORIGIN = "https://przepisy.example";
const DAY = 24 * 60 * 60_000;
const iphone = readFileSync(new URL("../images/iphone.heic", import.meta.url));

let app: FastifyInstance;
let photos: PhotoService;
let cookies: Record<string, string>;
/** Makes the storage fail for matching keys. */
let broken: RegExp | null = null;

beforeAll(async () => {
  photos = createPhotoService({
    client: db.client,
    storage: {
      ...storage.files,
      put: (key, data) =>
        broken?.test(key)
          ? Promise.reject(new Error("the storage is down"))
          : storage.files.put(key, data),
    },
    maxPixels: 4_000_000,
  });
  app = await buildApp({
    env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 1 },
    database: { client: db.client, ping: () => Promise.resolve() },
    photos,
    logger: false,
  });
  const { token } = await createSetupToken(db.client, "Tablet");
  const response = await app.inject({
    method: "POST",
    url: "/device-session",
    headers: { origin: ORIGIN },
    payload: { token },
  });
  cookies = Object.fromEntries(response.cookies.map(({ name, value }) => [name, value]));
});
afterAll(() => app.close());

beforeEach(async () => {
  broken = null;
  await db.client.recipe.deleteMany();
  await db.client.mediaAsset.deleteMany();
  await db.client.looseFile.deleteMany();
  for (const key of await storage.list()) await storage.files.remove(key);
});

let shade = 0;
/** A new picture each time, wider than high. */
function jpeg({ width = 1200, height = 900, orientation = 1 } = {}) {
  shade += 1;
  // Neighbouring colours could become the same file.
  const background = { r: (shade * 40) % 240, g: Math.floor(shade / 6) * 40, b: 140 };
  return sharp({ create: { width, height, channels: 3, background } })
    .withMetadata({ orientation })
    .jpeg()
    .toBuffer();
}

const send = (file: Buffer | string, role = "ORIGINAL", type = "image/jpeg") =>
  app.inject({
    method: "POST",
    url: `/photos?role=${role}`,
    cookies,
    headers: { origin: ORIGIN, "content-type": type },
    payload: file,
  });
async function upload(file: Buffer, role = "ORIGINAL", type?: string): Promise<Photo> {
  const response = await send(file, role, type);
  expect(response.statusCode, response.body).toBe(200);
  return photoSchema.parse(response.json());
}
const get = (url: string, headers = {}) => app.inject({ url, cookies, headers });
const change = (method: "POST" | "PUT", url: string, payload: object) =>
  app.inject({ method, url, cookies, headers: { origin: ORIGIN }, payload });
const code = (response: { json(): { error: { code: string } } }) =>
  response.json().error.code;

/** Saves a recipe with these photographs, as the form does. */
async function save(
  dishPhotoId: string | null,
  originalPhotoIds: string[],
  saved?: { id: string; version: number },
) {
  const recipe = {
    name: "Makowiec",
    personalNotes: null,
    ingredientGroups: [{ name: null, ingredients: [{ text: "mak" }] }],
    steps: [{ text: "Upiec." }],
    tips: [],
    categoryIds: [],
    tags: [],
    dishPhotoId,
    originalPhotoIds,
  };
  const response = saved
    ? await change("PUT", `/recipes/${saved.id}`, { version: saved.version, recipe })
    : await change("POST", "/recipes", { id: randomUUID(), recipe, allowSimilar: true });
  expect(response.statusCode, response.body).toBe(200);
  const body = response.json<{ recipe?: unknown }>();
  return recipeDetailsSchema.parse(body.recipe ?? body);
}
const cleanUpIn = (days: number) =>
  photos.cleanUp(
    (error) => {
      throw error;
    },
    new Date(Date.now() + days * DAY),
  );

describe("uploading", () => {
  it("keeps the exact file and serves upright copies", async () => {
    const file = await jpeg({ orientation: 6 });
    const photo = await upload(file);
    expect(photo).toMatchObject({ role: "ORIGINAL", rotation: 0 });
    expect(photo.images.map(({ width, height }) => [width, height])).toEqual([
      [480, 640],
      [900, 1200],
    ]);
    for (const { url, width, height } of photo.images) {
      const image = await get(url);
      expect(image.headers).toMatchObject({
        "content-type": "image/webp",
        "cache-control": "private, max-age=3600",
        "x-content-type-options": "nosniff",
      });
      expect(await sharp(image.rawPayload).metadata()).toMatchObject({ width, height });
      const again = await get(url, { "if-none-match": image.headers.etag });
      expect(again.statusCode).toBe(304);
    }
    const original = await get(photo.originalUrl);
    expect(original.rawPayload.equals(file)).toBe(true);
    expect(original.headers).toMatchObject({
      "content-type": "image/jpeg",
      "content-length": String(file.length),
      "content-disposition": expect.stringMatching(
        /^attachment; filename="oryginalny-przepis-\w+\.jpg"$/,
      ) as string,
      "cache-control": "no-store",
    });
    expect((await storage.list()).map((key) => key.split("/")[0])).toEqual([
      "copies",
      "copies",
      "copies",
      "recipe-originals",
    ]);
    expect(await db.client.looseFile.count()).toBe(0);
  });

  it("accepts PNG, WebP and photographs of an iPhone", async () => {
    const picture = sharp(await jpeg({ width: 80, height: 60 }));
    await upload(await picture.clone().png().toBuffer(), "DISH", "image/png");
    await upload(await picture.clone().webp().toBuffer(), "DISH", "image/webp");
    // Many browsers do not know the type of a HEIC file.
    const photo = await upload(iphone, "ORIGINAL", "application/octet-stream");
    expect(photo.images.at(-1)).toMatchObject({ width: 300, height: 400 });
    const original = await get(photo.originalUrl);
    expect(original.headers["content-type"]).toBe("image/heic");
    expect(original.rawPayload.equals(iphone)).toBe(true);

    const { data, mimeType } = await photos.readForRecognition(photo.id);
    expect(mimeType).toBe("image/jpeg");
    expect(await sharp(data).metadata()).toMatchObject({ format: "jpeg", width: 300 });
  });

  it("refuses everything else, and stores none of it", async () => {
    const good = await jpeg();
    const cases: [Buffer | string, string, string, number][] = [
      ["<script>alert(1)</script>", "image/jpeg", "PHOTO_UNSUPPORTED", 415],
      [
        "<svg xmlns='http://www.w3.org/2000/svg'/>",
        "image/svg+xml",
        "PHOTO_UNSUPPORTED",
        415,
      ],
      [good, "text/html", "PHOTO_UNSUPPORTED", 415],
      ["{}", "application/json", "PHOTO_UNSUPPORTED", 415],
      [good.subarray(0, good.length / 2), "image/jpeg", "PHOTO_DAMAGED", 422],
      [Buffer.alloc(1024 * 1024 + 1), "image/jpeg", "PAYLOAD_TOO_LARGE", 413],
      [
        await jpeg({ width: 2500, height: 2000 }),
        "image/jpeg",
        "PHOTO_DIMENSIONS_TOO_LARGE",
        422,
      ],
    ];
    for (const [file, type, expected, status] of cases) {
      const response = await send(file, "ORIGINAL", type);
      expect([code(response), response.statusCode]).toEqual([expected, status]);
    }
    expect((await send(good, "OTHER")).statusCode).toBe(400);
    expect(await storage.list()).toEqual([]);
    expect(await db.client.mediaAsset.count()).toBe(0);
  });

  it("stores the same file once, also when it is sent twice at the same time", async () => {
    const file = await jpeg();
    const all = await Promise.all([upload(file), upload(file), upload(file)]);
    all.push(await upload(file));
    expect(new Set(all.map((photo) => photo.id)).size).toBe(1);
    expect(await storage.list()).toHaveLength(4);
  });

  it("can be repeated after a failure, which leaves nothing behind", async () => {
    const file = await jpeg();
    broken = /thumbnail/;
    const failed = await send(file);
    expect(failed.statusCode).toBe(500);
    expect(await db.client.mediaAsset.count()).toBe(0);
    // Some files had already arrived.
    await vi.waitFor(async () => expect(await storage.list()).toHaveLength(3));

    broken = null;
    const photo = await upload(file);
    expect(await cleanUpIn(1)).toEqual({ photos: 0, files: 4 });
    expect(await storage.list()).toHaveLength(4);
    expect((await get(photo.originalUrl)).rawPayload.equals(file)).toBe(true);
  });
});

describe("access", () => {
  it("is closed to strangers, and the storage has no public addresses", async () => {
    const file = await jpeg();
    const photo = await upload(file);
    for (const url of [photo.originalUrl, ...photo.images.map((image) => image.url)]) {
      const response = await app.inject({ url });
      expect(response.statusCode).toBe(401);
      expect(response.headers["cache-control"]).toBe("no-store");
    }
    const strangers = [
      { method: "POST", url: "/photos?role=DISH" },
      { method: "POST", url: "/photos/renew" },
      { method: "PUT", url: `/photos/${photo.id}/rotation` },
    ] as const;
    for (const request of strangers) {
      const headers = { origin: ORIGIN };
      expect((await app.inject({ ...request, headers })).statusCode).toBe(401);
      // Another site cannot use the cookie of the device.
      expect((await app.inject({ ...request, cookies })).statusCode).toBe(403);
    }
    for (const key of await storage.list()) {
      expect((await fetch(`${storage.address}/${key}`)).status).toBe(403);
      expect(JSON.stringify(photo)).not.toContain(key);
    }
  });

  it("answers 404 for what does not exist, and 503 without storage", async () => {
    const [photo, other] = [await upload(await jpeg()), await upload(await jpeg())];
    const mixed = other.images[0]!.url.replace(other.id, photo.id);
    for (const url of [mixed, `/photos/${randomUUID()}/original`]) {
      expect(code(await get(url))).toBe("NOT_FOUND");
    }
    for (const key of await storage.list()) await storage.files.remove(key);
    const response = await get(photo.originalUrl);
    expect([response.statusCode, code(response)]).toEqual([503, "STORAGE_UNAVAILABLE"]);
  });
});

describe("turning", () => {
  it("makes new copies and leaves the original alone", async () => {
    const file = await jpeg();
    const photo = await upload(file);
    const turn = (rotation: number) =>
      change("PUT", `/photos/${photo.id}/rotation`, { rotation });
    const turned = photoSchema.parse((await turn(90)).json());
    expect(turned).toMatchObject({ id: photo.id, rotation: 90 });
    expect(turned.images.at(-1)).toMatchObject({ width: 900, height: 1200 });
    const image = await get(turned.images[0]!.url);
    expect(await sharp(image.rawPayload).metadata()).toMatchObject({ width: 480 });
    expect((await get(photo.images[0]!.url)).statusCode).toBe(404);
    expect((await get(photo.originalUrl)).rawPayload.equals(file)).toBe(true);

    expect((await turn(90)).json()).toEqual(turned);
    expect((await turn(45)).statusCode).toBe(400);
    expect(await cleanUpIn(0)).toEqual({ photos: 0, files: 3 });
    expect(await storage.list()).toHaveLength(4);
  });
});

describe("photographs of recipes", () => {
  it("are replaced and removed without touching the original recipe", async () => {
    const [page1, page2] = [await jpeg(), await jpeg()];
    const [a, b] = [await upload(page1), await upload(page2)];
    const [first, second] = [
      await upload(await jpeg(), "DISH"),
      await upload(await jpeg(), "DISH"),
    ];
    const recipe = await save(first.id, [b.id, a.id]);
    expect(recipe.dishPhoto).toEqual(first);
    expect(recipe.originalPhotos).toEqual([b, a]);
    const list = (await get("/recipes")).json<{ recipes: object[] }>();
    expect(list.recipes).toMatchObject([{ dishPhoto: { id: first.id } }]);

    const replaced = await save(second.id, [b.id, a.id], recipe);
    expect(replaced.dishPhoto).toEqual(second);
    const removed = await save(null, [b.id, a.id], replaced);
    expect(removed.dishPhoto).toBeNull();
    expect(removed.originalPhotos).toEqual([b, a]);

    // For a month, a photograph that was removed by mistake is still there.
    await cleanUpIn(0);
    expect(await cleanUpIn(29)).toEqual({ photos: 0, files: 0 });
    expect(await cleanUpIn(31)).toEqual({ photos: 2, files: 8 });
    expect((await get(first.originalUrl)).statusCode).toBe(404);
    expect((await get(a.originalUrl)).rawPayload.equals(page1)).toBe(true);
    expect((await get(b.originalUrl)).rawPayload.equals(page2)).toBe(true);
    expect(await storage.list()).toHaveLength(8);
  });

  it("never mix, even when the same file is used for both", async () => {
    const file = await jpeg();
    const [page, dish] = [await upload(file), await upload(file, "DISH")];
    expect(dish.id).not.toBe(page.id);
    const recipe = await save(dish.id, [page.id]);
    await change("PUT", `/photos/${dish.id}/rotation`, { rotation: 180 });
    expect((await getMedia(db.client, page.id)).rotation).toBe(0);

    const wrong = await change("PUT", `/recipes/${recipe.id}`, {
      version: recipe.version + 1,
      recipe: { ...recipe, tags: [], dishPhotoId: page.id, originalPhotoIds: [] },
    });
    expect(wrong.statusCode).toBe(404);
  });

  it("stay as long as any recipe shows them", async () => {
    const page = await upload(await jpeg());
    const [first, second] = [await save(null, [page.id]), await save(null, [page.id])];
    await save(null, [], first);
    await cleanUpIn(0);
    expect(await cleanUpIn(100)).toEqual({ photos: 0, files: 0 });
    expect((await get(page.originalUrl)).statusCode).toBe(200);

    await db.client.recipe.delete({ where: { id: second.id } });
    await cleanUpIn(0);
    expect(await cleanUpIn(31)).toEqual({ photos: 1, files: 4 });
    expect(await storage.list()).toEqual([]);
  });

  it("wait for a form that is not finished, and are deleted if it never is", async () => {
    const photo = await upload(await jpeg());
    const renew = (ids: string[]) => change("POST", "/photos/renew", { ids });
    expect((await renew([photo.id, randomUUID()])).json()).toEqual({ photos: [photo] });
    expect(await cleanUpIn(29)).toMatchObject({ photos: 0 });
    expect(await cleanUpIn(31)).toEqual({ photos: 1, files: 4 });
    expect((await renew([photo.id])).json()).toEqual({ photos: [] });
  });

  it("are not touched by changes from elsewhere", async () => {
    const { id } = await createRecipe(db.client, content(), "PUBLISHED");
    const page = await upload(await jpeg());
    await save(null, [page.id], { id, version: 1 });
    await change("PUT", `/recipes/${id}/favourite`, { isFavourite: true });
    const after = recipeDetailsSchema.parse((await get(`/recipes/${id}`)).json());
    expect(after.originalPhotos).toEqual([page]);
  });
});
