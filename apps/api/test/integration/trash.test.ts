import { randomUUID } from "node:crypto";
import {
  createCategory,
  createImport,
  createRecipe,
  createSetupToken,
  createTag,
  deleteCategory,
  getRecipe,
  setFavourite,
  updateRecipe,
} from "@przepisy/database";
import { content, useTestDatabase } from "@przepisy/database/testing";
import {
  type Photo,
  photoSchema,
  recipeDetailsSchema,
  TRASH_DAYS,
  trashEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { maintain } from "../../src/maintenance";
import { createPhotoService, type PhotoService } from "../../src/photos/photo-service";
import { useTestStorage } from "./test-storage";

const db = useTestDatabase();
const storage = useTestStorage();
const ORIGIN = "https://przepisy.example";
const DAY = 24 * 60 * 60_000;

let app: FastifyInstance;
let photos: PhotoService;
let cookies: Record<string, string>;

beforeAll(async () => {
  photos = createPhotoService({
    client: db.client,
    storage: storage.files,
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
  await db.client.importJob.deleteMany();
  await db.client.recipe.deleteMany();
  await db.client.tag.deleteMany();
  await db.client.mediaAsset.deleteMany();
  await db.client.looseFile.deleteMany();
  for (const key of await storage.list()) await storage.files.remove(key);
});

const get = (url: string) => app.inject({ url, cookies });
const send = (method: "POST" | "DELETE" | "PUT", url: string, payload?: object) =>
  app.inject({
    method,
    url,
    cookies,
    headers: { origin: ORIGIN },
    ...(payload && { payload }),
  });
const trash = async () =>
  trashEndpoint.response.parse((await get("/trash")).json()).recipes;

let shade = 0;
async function upload(role: "DISH" | "ORIGINAL"): Promise<Photo> {
  shade += 1;
  const background = { r: (shade * 40) % 240, g: Math.floor(shade / 6) * 40, b: 20 };
  const file = await sharp({
    create: { width: 80, height: 60, channels: 3, background },
  })
    .png()
    .toBuffer();
  const response = await app.inject({
    method: "POST",
    url: `/photos?role=${role}`,
    cookies,
    headers: { origin: ORIGIN, "content-type": "image/png" },
    payload: file,
  });
  return photoSchema.parse(response.json());
}

const add = (
  name: string,
  dish: Photo | null,
  originals: Photo[],
  change: Parameters<typeof content>[0] = {},
) =>
  createRecipe(
    db.client,
    {
      ...content({ name, ...change }),
      photos: {
        dishPhotoId: dish?.id ?? null,
        originalPhotoIds: originals.map(({ id }) => id),
      },
    },
    "PUBLISHED",
  );

const errors: unknown[] = [];
/** The scheduled task, as if the clock had moved on. */
async function maintainIn(days: number) {
  errors.length = 0;
  await maintain({
    client: db.client,
    photos,
    log: { info: () => undefined, error: (error: unknown) => void errors.push(error) },
    now: new Date(Date.now() + days * DAY),
  });
  expect(errors).toEqual([]);
}

describe("the trash", () => {
  it("hides a recipe everywhere, and brings all of it back", async () => {
    const [category, forgotten] = [
      await createCategory(db.client, "Na święta"),
      await createCategory(db.client, "Do usunięcia"),
    ];
    const tag = await createTag(db.client, "Od babci");
    const [dish, page1, page2] = [
      await upload("DISH"),
      await upload("ORIGINAL"),
      await upload("ORIGINAL"),
    ];
    const { id } = await add("Makowiec", dish, [page2, page1], {
      personalNotes: "Zawsze podwójna porcja.",
      ingredientGroups: [
        { name: "Ciasto", ingredients: ["500 g mąki", "drożdże"] },
        { name: "Masa", ingredients: ["mak"] },
      ],
      steps: ["Zagnieść.", "Upiec."],
      tips: ["Nie kroić na ciepło."],
      categoryIds: [category.id, forgotten.id],
      tagIds: [tag.id],
    });
    await setFavourite(db.client, id, true);
    const before = recipeDetailsSchema.parse((await get(`/recipes/${id}`)).json());

    const response = await send("DELETE", `/recipes/${id}`);
    expect([response.statusCode, response.json()]).toEqual([200, { id }]);
    for (const url of [
      "/recipes",
      "/recipes?search=makowiec",
      "/recipes?favourites=true",
      `/recipes?category=${category.id}`,
    ]) {
      expect((await get(url)).json()).toEqual({ recipes: [], total: 0 });
    }
    expect((await get("/search-suggestions?text=mak")).json()).toMatchObject({
      recipes: [],
    });
    expect((await get("/offline-copy")).json()).toMatchObject({ recipes: [] });
    expect((await get(`/recipes/${id}`)).statusCode).toBe(404);
    expect((await send("DELETE", `/recipes/${id}`)).statusCode).toBe(404);

    const [trashed] = await trash();
    expect(trashed).toMatchObject({ id, name: "Makowiec", photo: { id: dish.id } });
    const time = Date.parse(trashed!.deletedAt);
    expect(Math.abs(Date.now() - time)).toBeLessThan(10_000);
    expect(Date.parse(trashed!.deleteAfter) - time).toBe(TRASH_DAYS * DAY);
    expect((await get(trashed!.photo!.images[0]!.url)).statusCode).toBe(200);

    // A label that was deleted in the meantime does not come back.
    await deleteCategory(db.client, forgotten.id);
    expect((await send("POST", `/trash/${id}/restore`, {})).json()).toEqual({ id });
    const after = recipeDetailsSchema.parse((await get(`/recipes/${id}`)).json());
    expect(after).toEqual({
      ...before,
      version: expect.any(Number) as number,
      categories: ["Na święta"],
      categoryIds: [category.id],
    });
    expect(after.version).toBeGreaterThan(before.version);
    expect(await trash()).toEqual([]);
    expect((await send("POST", `/trash/${id}/restore`, {})).statusCode).toBe(404);
  });

  it("shows the first page of the original when there is no dish", async () => {
    const [page, second] = [await upload("ORIGINAL"), await upload("ORIGINAL")];
    const withPage = await add("Z notesu", null, [page, second]);
    const plain = await add("Bez zdjęć", null, []);
    await send("DELETE", `/recipes/${withPage.id}`);
    await send("DELETE", `/recipes/${plain.id}`);
    expect((await trash()).map(({ name, photo }) => [name, photo?.id])).toEqual([
      ["Bez zdjęć", undefined],
      ["Z notesu", page.id],
    ]);
  });

  it("deletes for good only what is in the trash", async () => {
    const { id } = await add("Zostaje", null, []);
    expect((await send("DELETE", `/trash/${id}`)).statusCode).toBe(404);
    expect((await get(`/recipes/${id}`)).statusCode).toBe(200);
    await send("DELETE", `/recipes/${id}`);
    expect((await send("DELETE", `/trash/${id}`)).json()).toEqual({ id });
    await expect(getRecipe(db.client, id)).rejects.toThrow();
  });

  it("is closed to strangers and to other sites", async () => {
    const { id } = await add("Zostaje", null, []);
    const requests = [
      { method: "GET", url: "/trash" },
      { method: "DELETE", url: `/recipes/${id}` },
      { method: "POST", url: `/trash/${id}/restore`, payload: {} },
      { method: "DELETE", url: `/trash/${id}` },
    ] as const;
    for (const request of requests) {
      const headers = { origin: ORIGIN };
      expect((await app.inject({ ...request, headers })).statusCode).toBe(401);
      if (request.method === "GET") continue;
      expect((await app.inject({ ...request, cookies })).statusCode).toBe(403);
    }
    expect((await get(`/recipes/${id}`)).statusCode).toBe(200);
  });
});

describe("the scheduled task", () => {
  it("deletes a recipe after 30 days, not before, and leaves all others", async () => {
    const [active, trashed, later] = [
      await add("Zostaje", null, []),
      await add("Znika", null, []),
      await add("Usunięty później", null, []),
    ];
    await send("DELETE", `/recipes/${trashed.id}`);
    await send("DELETE", `/recipes/${later.id}`);
    await db.client.recipe.update({
      where: { id: later.id },
      data: { deletedAt: new Date(Date.now() + 5 * DAY) },
    });

    await maintainIn(29.99);
    expect((await trash()).map(({ name }) => name)).toEqual([
      "Usunięty później",
      "Znika",
    ]);
    await maintainIn(30.01);
    expect((await trash()).map(({ name }) => name)).toEqual(["Usunięty później"]);
    await maintainIn(1000);
    expect(await trash()).toEqual([]);
    expect((await get(`/recipes/${active.id}`)).statusCode).toBe(200);
  });

  it("makes up for runs that were missed, and never touches a restored recipe", async () => {
    const [old, restored] = [
      await add("Dawno usunięty", null, []),
      await add("Przywrócony", null, []),
    ];
    await send("DELETE", `/recipes/${old.id}`);
    await send("DELETE", `/recipes/${restored.id}`);
    await send("POST", `/trash/${restored.id}/restore`, {});
    await maintainIn(400);
    expect(await trash()).toEqual([]);
    expect((await get(`/recipes/${restored.id}`)).statusCode).toBe(200);
  });

  it("keeps photographs that any other recipe uses, also one in the trash", async () => {
    const [own, shared, sharedDish] = [
      await upload("ORIGINAL"),
      await upload("ORIGINAL"),
      await upload("DISH"),
    ];
    const first = await add("Pierwszy", sharedDish, [own, shared]);
    const second = await add("Drugi", sharedDish, [shared]);
    await send("DELETE", `/recipes/${first.id}`);
    await send("DELETE", `/trash/${first.id}`);

    await maintainIn(0);
    // Its last photograph stays for a while, because an unfinished form can still name it.
    expect((await get(own.originalUrl)).statusCode).toBe(200);
    await maintainIn(31);
    expect((await get(own.originalUrl)).statusCode).toBe(404);
    for (const photo of [shared, sharedDish]) {
      expect((await get(photo.originalUrl)).statusCode).toBe(200);
      expect((await get(photo.images[0]!.url)).statusCode).toBe(200);
    }

    // In the trash, the second one still holds on to them.
    await send("DELETE", `/recipes/${second.id}`);
    await maintainIn(29);
    expect(await storage.list()).toHaveLength(8);
    await maintainIn(31);
    await maintainIn(62);
    expect(await storage.list()).toEqual([]);
    expect(await db.client.mediaAsset.count()).toBe(0);
    expect(await db.client.looseFile.count()).toBe(0);
  });

  it("keeps photographs of imports, also the dish that only a review names", async () => {
    const [page, dish] = [await upload("ORIGINAL"), await upload("DISH")];
    const { id } = await add("Z importu", dish, [page]);
    const job = await createImport(db.client, {
      id: randomUUID(),
      sourceText: null,
      photoIds: [page.id],
      fingerprint: "a".repeat(64),
    });
    await db.client.importDraft.create({
      data: {
        id: randomUUID(),
        jobId: job.id,
        position: 0,
        content: {},
        review: { dishPhotoId: dish.id },
      },
    });
    await send("DELETE", `/recipes/${id}`);
    await maintainIn(31);
    await maintainIn(100);
    expect((await get(page.originalUrl)).statusCode).toBe(200);
    expect((await get(dish.originalUrl)).statusCode).toBe(200);

    // Once the import is closed, only its photographs of the original stay.
    await db.client.importJob.update({
      where: { id: job.id },
      data: { closedAt: new Date() },
    });
    await maintainIn(200);
    expect((await get(dish.originalUrl)).statusCode).toBe(404);
    expect((await get(page.originalUrl)).statusCode).toBe(200);
  });
});

it("refuses an edit that arrives after the recipe went to the trash", async () => {
  const { id, version } = await add("Usunięty", null, []);
  await send("DELETE", `/recipes/${id}`);
  await expect(updateRecipe(db.client, id, version, content())).rejects.toThrow();
  expect((await trash())[0]!.name).toBe("Usunięty");
});
