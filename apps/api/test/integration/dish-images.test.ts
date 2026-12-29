import { randomUUID } from "node:crypto";
import {
  createSetupToken,
  moveRecipeToTrash,
  publishNewRecipe,
  setDishPhoto,
} from "@przepisy/database";
import { content, saveImage, useTestDatabase } from "@przepisy/database/testing";
import {
  type DishImage,
  dishImagesEndpoint,
  type DishImageRecipe,
  type MissingDishImages,
  missingDishImagesSchema,
  type Photo,
  photoSchema,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { buildApp } from "../../src/app";
import {
  cleanUpDishImageJobs,
  createDishImageService,
  type DishImageService,
  type DishImageTimes,
} from "../../src/dish-images/dish-image-service";
import { DISH_PROMPT_VERSION } from "../../src/dish-images/prompt";
import { AppError } from "../../src/lib/app-error";
import { createPhotoService } from "../../src/photos/photo-service";
import {
  type FakeImageApi,
  paintedImage,
  refusedImage,
  startFakeImageApi,
} from "../fake-image-api";
import { useTestStorage } from "./test-storage";

/* From the request to the stored image, with the real SDK, database and storage. Only OpenAI
 * is replaced. */

const db = useTestDatabase();
const storage = useTestStorage();
const ORIGIN = "https://przepisy.example";
const DAY_MS = 24 * 60 * 60_000;
const FAST: DishImageTimes = {
  claimMs: 60_000,
  checkMs: 20,
  idleMs: 20,
  retryMs: 1,
  storeAgainMs: 1,
};
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const recipe: DishImageRecipe = {
  name: "Sernik",
  ingredientGroups: [{ name: null, ingredients: ["1 kg twarogu"] }],
  steps: ["Upiec."],
  tips: [],
};

let api: FakeImageApi;
let app: FastifyInstance;
let service: DishImageService;
let services: DishImageService[] = [];
let cookies: Record<string, string>;
/** How many of the next files the storage refuses. */
let failingFiles = 0;

const photos = () =>
  createPhotoService({
    client: db.client,
    maxPixels: 10_000_000,
    storage: {
      ...storage.files,
      put: (key, data) => {
        if (failingFiles <= 0) return storage.files.put(key, data);
        failingFiles -= 1;
        return Promise.reject(unavailable());
      },
    },
  });
const unavailable = () => new AppError("STORAGE_UNAVAILABLE", "down");

/** One process of the API. A second one shows what happens after a restart. */
function newService(times: Partial<DishImageTimes> = {}) {
  const service = createDishImageService({
    client: db.client,
    photos: photos(),
    painter: api.painter,
    times: { ...FAST, ...times },
  });
  services.push(service);
  return service;
}
const newApp = (dishImages?: DishImageService) =>
  buildApp({
    env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 5 },
    database: { client: db.client, ping: () => Promise.resolve() },
    photos: photos(),
    dishImages,
    logger: false,
  });

beforeAll(async () => {
  api = await startFakeImageApi();
  const { token } = await createSetupToken(db.client, "Tablet");
  const entrance = await newApp();
  const response = await entrance.inject({
    method: "POST",
    url: "/device-session",
    headers: { origin: ORIGIN },
    payload: { token },
  });
  cookies = Object.fromEntries(response.cookies.map(({ name, value }) => [name, value]));
  await entrance.close();
});
beforeEach(async () => {
  api.reset();
  failingFiles = 0;
  vi.clearAllMocks();
  await db.client.imageGenerationJob.deleteMany();
  service = newService();
  app = await newApp(service);
});
afterEach(async () => {
  await Promise.all(services.map((one) => one.stop()));
  services = [];
  await app.close();
});
afterAll(() => api.close());

const post = (url: string, payload: object = {}) =>
  app.inject({ method: "POST", url, cookies, headers: { origin: ORIGIN }, payload });
async function ok(answer: ReturnType<typeof post>) {
  const response = await answer;
  expect(response.statusCode, response.body).toBe(200);
  return response.json<unknown>();
}
const images = async (answer: ReturnType<typeof post>): Promise<DishImage[]> =>
  dishImagesEndpoint.response.parse(await ok(answer)).images;

const start = (recipeId: string, id: string = randomUUID()) =>
  images(post("/dish-images", { id, recipeId, recipe }));
const list = (recipeId: string) =>
  images(app.inject({ url: `/dish-images?recipeId=${recipeId}`, cookies }));
const accept = async (id: string): Promise<Photo> =>
  photoSchema.parse(await ok(post(`/dish-images/${id}/accept`)));
const discard = (recipeId: string) => images(post("/dish-images/discard", { recipeId }));

const until = (recipeId: string, status: DishImage["status"], count = 1) =>
  vi.waitFor(
    async () => {
      const all = await list(recipeId);
      expect(all).toHaveLength(count);
      expect(all.at(-1)!.status).toBe(status);
      return all.at(-1)!;
    },
    { timeout: 8_000, interval: 20 },
  );
const row = (id: string) =>
  db.client.imageGenerationJob.findUniqueOrThrow({ where: { id } });
const asset = (id: string) =>
  db.client.mediaAsset.findUnique({ where: { id }, include: { variants: true } });

/** Starts one image and waits for it. */
async function generate(recipeId: string, count = 1) {
  await start(recipeId);
  const image = await until(recipeId, "SUCCEEDED", count);
  return { id: image.id, photo: image.photo! };
}

const cleanUp = async (now = new Date()) => {
  await cleanUpDishImageJobs(db.client, now);
  await photos().cleanUp((error) => {
    throw error;
  }, now);
};

describe("a generated image", () => {
  it("is stored privately with copies in 4:3, and remembers how it was made", async () => {
    service.run(log);
    const recipeId = randomUUID();
    const { id, photo } = await generate(recipeId);
    expect(photo.role).toBe("DISH");
    expect(photo.images.map(({ width, height }) => [width, height])).toEqual([
      [480, 360],
      [960, 720],
      [1600, 1200],
    ]);
    // Neither the origin nor the prompt reaches the web app.
    const answer = JSON.stringify(await list(recipeId));
    expect(answer).not.toMatch(/GENERATED|prompt|model|storageKey/i);

    expect(await row(id)).toMatchObject({
      model: "test-image-model",
      quality: "low",
      promptVersion: DISH_PROMPT_VERSION,
      prompt: api.requests[0]!.prompt,
      attempts: 1,
      decision: null,
    });
    expect(api.requests[0]!.prompt).toContain("1 kg twarogu");
    const stored = (await asset(photo.id))!;
    expect(stored).toMatchObject({ origin: "GENERATED", role: "DISH" });
    expect(stored.expiresAt!.getTime()).toBeLessThan(Date.now() + 8 * DAY_MS);

    const url = photo.images[0]!.url;
    expect((await app.inject(url)).statusCode).toBe(401);
    const file = await app.inject({ url, cookies });
    expect(file.headers["cache-control"]).toContain("private");
    expect(await sharp(file.rawPayload).metadata()).toMatchObject({
      width: 480,
      height: 360,
      format: "webp",
    });
    // The log says what happened, but never what the recipe says.
    expect(JSON.stringify(log.info.mock.calls)).not.toContain("twarog");
  });

  it("of another shape is cut to 4:3 in the middle", async () => {
    api.onRequest = () => paintedImage({ size: "1200x1200" });
    service.run(log);
    const { photo } = await generate(randomUUID());
    expect(photo.images.at(-1)).toMatchObject({ width: 1200, height: 900 });
  });

  it("is never started by saving a recipe", async () => {
    service.run(log);
    await publishNewRecipe(db.client, randomUUID(), content());
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await db.client.imageGenerationJob.count()).toBe(0);
    expect(api.requests).toHaveLength(0);
  });
});

describe("asking for an image", () => {
  it("is closed to unauthorized devices", async () => {
    const headers = { origin: ORIGIN };
    const id = randomUUID();
    const send = (url: string, payload: object) =>
      app.inject({ method: "POST", url, headers, payload });
    const answers = await Promise.all([
      send("/dish-images", { id, recipeId: id, recipe }),
      send("/dish-images/discard", { recipeId: id }),
      send(`/dish-images/${id}/accept`, {}),
      app.inject(`/dish-images?recipeId=${id}`),
    ]);
    expect(answers.map(({ statusCode }) => statusCode)).toEqual([401, 401, 401, 401]);
    expect(await db.client.imageGenerationJob.count()).toBe(0);
  });

  it("needs a key for OpenAI, but earlier images do not", async () => {
    service.run(log);
    const recipeId = randomUUID();
    const { id, photo } = await generate(recipeId);
    await app.close();
    app = await newApp();
    const refused = await post("/dish-images", { id: randomUUID(), recipeId, recipe });
    expect(refused.statusCode).toBe(503);
    expect(refused.json()).toMatchObject({ error: { code: "DISH_IMAGES_UNAVAILABLE" } });
    expect((await accept(id)).id).toBe(photo.id);
  });

  it("needs a name and an ingredient, but no steps yet", async () => {
    const statuses = [];
    for (const change of [
      { name: " " },
      { ingredientGroups: [{ name: "Ciasto", ingredients: [] }] },
      { steps: [] },
    ]) {
      const payload = {
        id: randomUUID(),
        recipeId: randomUUID(),
        recipe: { ...recipe, ...change },
      };
      statuses.push((await post("/dish-images", payload)).statusCode);
    }
    expect(statuses).toEqual([400, 400, 200]);
  });

  it("several times at once makes only one", async () => {
    const recipeId = randomUUID();
    const id = randomUUID();
    const answers = await Promise.all([
      start(recipeId, id),
      start(recipeId, id),
      start(recipeId),
      start(recipeId),
    ]);
    expect(new Set(answers.flat().map((image) => image.id)).size).toBe(1);
    service.run(log);
    newService().run(log);
    await until(recipeId, "SUCCEEDED");
    expect(api.requests).toHaveLength(1);
  });

  it("is limited for each minute", async () => {
    const statuses = [];
    for (let count = 0; count < 11; count += 1) {
      const payload = { id: randomUUID(), recipeId: randomUUID(), recipe };
      statuses.push((await post("/dish-images", payload)).statusCode);
    }
    expect(statuses).toEqual([...Array<number>(10).fill(200), 429]);
  });
});

describe("failures", () => {
  it("that may pass are tried again", async () => {
    let refusals = 2;
    api.onRequest = (request) =>
      refusals-- > 0 ? refusedImage(503, "overloaded") : paintedImage(request);
    service.run(log);
    const { id } = await generate(randomUUID());
    expect(await row(id)).toMatchObject({ attempts: 3, errorCode: null });
  });

  it("wait between attempts, visibly, and can be cancelled then", async () => {
    service = newService({ retryMs: 60_000 });
    service.run(log);
    api.onRequest = () => refusedImage(503, "overloaded");
    const recipeId = randomUUID();
    await start(recipeId);
    const { id, errorCode } = await until(recipeId, "RETRYABLE");
    expect(errorCode).toBe("SERVICE_UNAVAILABLE");
    expect(await discard(recipeId)).toEqual([]);
    expect(await row(id)).toMatchObject({ status: "FAILED", errorCode: "CANCELLED" });
  });

  it.each([
    [() => refusedImage(503, "overloaded"), "SERVICE_UNAVAILABLE", 4],
    [() => refusedImage(400, "moderation_blocked"), "REFUSED", 1],
    [() => refusedImage(401, "invalid_api_key"), "NOT_CONFIGURED", 1],
    [
      () => ({ status: 200, body: { data: [{ b64_json: "bm90IGFuIGltYWdl" }] } }),
      "RESULT_INVALID",
      2,
    ],
  ] as const)("end after some attempts (%#)", async (reply, code, attempts) => {
    api.onRequest = reply;
    service.run(log);
    const recipeId = randomUUID();
    await start(recipeId);
    const image = await until(recipeId, "FAILED");
    expect(image).toMatchObject({ errorCode: code, photo: null });
    expect(api.requests).toHaveLength(attempts);

    // The user tries again, and the failure is forgotten.
    api.onRequest = paintedImage;
    await generate(recipeId);
  });

  it("of the storage do not cost a second image", async () => {
    failingFiles = 2;
    service.run(log);
    await generate(randomUUID());
    expect(api.requests).toHaveLength(1);
  });

  it("a planned restart gives the job back, and the next process finishes it", async () => {
    api.onRequest = () => new Promise(() => undefined);
    service.run(log);
    const recipeId = randomUUID();
    const [image] = await start(recipeId);
    await vi.waitFor(() => expect(api.requests).toHaveLength(1));
    await service.stop();
    expect(await row(image!.id)).toMatchObject({ status: "QUEUED", attempts: 0 });
    api.onRequest = paintedImage;
    newService().run(log);
    await until(recipeId, "SUCCEEDED");
  });

  it("a crash is noticed when the claim ends, but not without an end", async () => {
    const crash = async (attempts: number, errorCode: string | null = null) => {
      const recipeId = randomUUID();
      const [image] = await start(recipeId);
      await db.client.imageGenerationJob.update({
        where: { id: image!.id },
        data: {
          status: "RUNNING",
          attempts,
          errorCode,
          claimId: randomUUID(),
          claimedUntil: new Date("2020-01-01"),
        },
      });
      return recipeId;
    };
    const once = await crash(1);
    const often = await crash(2);
    const oftenAfterFailure = await crash(4, "SERVICE_UNAVAILABLE");
    service.run(log);
    await until(once, "SUCCEEDED");
    expect((await until(often, "FAILED")).errorCode).toBe("INTERRUPTED");
    expect((await until(oftenAfterFailure, "FAILED")).errorCode).toBe("INTERRUPTED");
    expect(api.requests).toHaveLength(1);
  });

  it("keeps a slow job, however long the claim is", async () => {
    let finish = () => {};
    api.onRequest = async (request) => {
      await new Promise<void>((resolve) => (finish = resolve));
      return paintedImage(request);
    };
    service = newService({ claimMs: 200 });
    service.run(log);
    newService({ claimMs: 200 }).run(log);
    const recipeId = randomUUID();
    await start(recipeId);
    await vi.waitFor(() => expect(api.requests).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 600));
    finish();
    await until(recipeId, "SUCCEEDED");
    expect(api.requests).toHaveLength(1);
  });
});

describe("the decision", () => {
  it("cancelling stops the request and leaves nothing behind", async () => {
    api.onRequest = () => new Promise(() => undefined);
    service.run(log);
    const recipeId = randomUUID();
    const [image] = await start(recipeId);
    await vi.waitFor(() => expect(api.requests).toHaveLength(1));
    expect(await discard(recipeId)).toEqual([]);
    await vi.waitFor(async () =>
      expect(await row(image!.id)).toMatchObject({
        status: "FAILED",
        errorCode: "CANCELLED",
        decision: "DISCARDED",
      }),
    );
    await vi.waitFor(() => expect(api.aborted).toBe(1));
  });

  it("cancelling a job that has not begun means it never begins", async () => {
    const recipeId = randomUUID();
    await start(recipeId);
    await discard(recipeId);
    service.run(log);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.requests).toHaveLength(0);
  });

  it("an image that arrives after cancelling expires at once", async () => {
    service = newService({ checkMs: 60_000 });
    let finish = () => {};
    api.onRequest = async (request) => {
      await new Promise<void>((resolve) => (finish = resolve));
      return paintedImage(request);
    };
    service.run(log);
    const recipeId = randomUUID();
    const [image] = await start(recipeId);
    await vi.waitFor(() => expect(api.requests).toHaveLength(1));
    await discard(recipeId);
    finish();
    await vi.waitFor(async () => expect((await row(image!.id)).status).toBe("SUCCEEDED"));
    const { assetId } = await row(image!.id);
    await cleanUp();
    expect(await asset(assetId!)).toBeNull();
  });

  it("a second image keeps the first, until one of them is accepted", async () => {
    service.run(log);
    const recipeId = randomUUID();
    const first = await generate(recipeId);
    const second = await generate(recipeId, 2);
    expect((await list(recipeId)).map(({ id }) => id)).toEqual([first.id, second.id]);

    expect((await accept(first.id)).id).toBe(first.photo.id);
    // A lost answer is asked for again.
    expect((await accept(first.id)).id).toBe(first.photo.id);
    expect(await list(recipeId)).toEqual([]);
    expect((await post(`/dish-images/${second.id}/accept`)).statusCode).toBe(409);
    await discard(recipeId);

    const files = (await asset(second.photo.id))!;
    await cleanUp();
    expect(await asset(second.photo.id)).toBeNull();
    const left = await storage.list();
    for (const file of [files, ...files.variants]) {
      expect(left).not.toContain(file.storageKey);
    }
    const kept = (await asset(first.photo.id))!;
    expect(left).toContain(kept.storageKey);
    expect(kept.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 29 * DAY_MS);
  });

  it("changes neither the recipe nor its original before the recipe is saved", async () => {
    service.run(log);
    const { asset: original } = await saveImage(db.client);
    const { asset: old } = await saveImage(db.client, { role: "DISH" }, ["CARD"]);
    const recipeId = randomUUID();
    const change = (dishPhotoId: string | null) => ({
      ...content(),
      photos: { dishPhotoId, originalPhotoIds: [original.id] },
    });
    await publishNewRecipe(db.client, recipeId, change(old.id));
    const links = () =>
      db.client.recipeMedia.findMany({
        where: { recipeId },
        select: { assetId: true, role: true },
        orderBy: { role: "asc" },
      });
    const before = await links();
    const originalBefore = await asset(original.id);

    await generate(recipeId);
    await discard(recipeId);
    expect(await links()).toEqual(before);
    const { id, photo } = await generate(recipeId);
    await accept(id);
    expect(await links()).toEqual(before);

    // The user saves the recipe with the new photograph, and later without any.
    await publishNewRecipe(db.client, recipeId, change(photo.id));
    expect(await links()).toEqual([
      { assetId: photo.id, role: "DISH" },
      { assetId: original.id, role: "ORIGINAL" },
    ]);
    await cleanUp();
    expect(await asset(photo.id)).toMatchObject({ expiresAt: null });
    await db.client.recipeMedia.deleteMany({ where: { recipeId, role: "DISH" } });
    await cleanUp();
    await cleanUp(new Date(Date.now() + 31 * DAY_MS));
    expect(await asset(photo.id)).toBeNull();
    expect(await asset(original.id)).toEqual(originalBefore);
  });

  it("that never comes ends after a week, and the traces after a month", async () => {
    service.run(log);
    const recipeId = randomUUID();
    const { id, photo } = await generate(recipeId);
    await cleanUp(new Date(Date.now() + 6 * DAY_MS));
    expect(await list(recipeId)).toHaveLength(1);
    await cleanUp(new Date(Date.now() + 8 * DAY_MS));
    expect(await asset(photo.id)).toBeNull();
    expect(await list(recipeId)).toEqual([]);
    expect(await row(id)).toMatchObject({ decision: "DISCARDED", assetId: null });
    await cleanUp(new Date(Date.now() + 32 * DAY_MS));
    expect(await db.client.imageGenerationJob.count({ where: { id } })).toBe(0);
  });
});

describe("photographs for all recipes without one", () => {
  const RUN = "/dish-images/missing";
  const state = async (answer: ReturnType<typeof post>): Promise<MissingDishImages> =>
    missingDishImagesSchema.parse(await ok(answer));
  const current = () => state(app.inject({ url: RUN, cookies }));
  const startRun = (id: string = randomUUID()) => state(post(RUN, { id }));
  const stopRun = () => state(post(`${RUN}/stop`));
  const finished = () =>
    vi.waitFor(
      async () => {
        const { missing, run } = await current();
        expect(run?.waiting).toBe(0);
        return { missing, ...run! };
      },
      { timeout: 8_000, interval: 20 },
    );
  const addRecipes = async (count: number, dishPhotoId: string | null = null) => {
    const ids = Array.from({ length: count }, () => randomUUID());
    for (const id of ids) {
      await publishNewRecipe(db.client, id, {
        ...content(),
        name: `Placek ${id}`,
        photos: { dishPhotoId, originalPhotoIds: [] },
      });
    }
    return ids;
  };
  const dishOf = async (recipeId: string) =>
    (await db.client.recipeMedia.findFirst({ where: { recipeId, role: "DISH" } }))
      ?.assetId ?? null;
  /** Lets each image wait until the test wants it. */
  function holdImages() {
    const waiting: (() => void)[] = [];
    api.onRequest = async (request) => {
      await new Promise<void>((resolve) => waiting.push(resolve));
      return paintedImage(request);
    };
    return async (count: number) => {
      await vi.waitFor(() => expect(waiting.length).toBeGreaterThanOrEqual(count));
      waiting[count - 1]!();
    };
  }

  beforeEach(async () => {
    await db.client.recipe.deleteMany();
  });

  it("are saved in the recipes, and leave every other recipe as it is", async () => {
    const { asset: old } = await saveImage(db.client, { role: "DISH" }, ["CARD"]);
    const [withPhoto] = await addRecipes(1, old.id);
    const [inTrash] = await addRecipes(1);
    await moveRecipeToTrash(db.client, inTrash!);
    const ids = await addRecipes(3);
    const before = await db.client.recipe.findMany({ orderBy: { id: "asc" } });
    expect(await current()).toEqual({ missing: 3, run: null });

    // Nothing begins by itself, however long the API runs.
    service.run(log);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.requests).toHaveLength(0);

    expect((await startRun()).run).toMatchObject({ waiting: 3, added: 0 });
    expect(await finished()).toMatchObject({ missing: 0, added: 3, failed: 0 });
    expect(api.requests).toHaveLength(3);
    for (const id of ids) {
      const photo = (await asset((await dishOf(id))!))!;
      expect(photo).toMatchObject({ origin: "GENERATED", expiresAt: null });
      expect(api.requests.some(({ prompt }) => prompt.includes(id))).toBe(true);
      // The form of the recipe does not offer the image a second time.
      expect(await list(id)).toEqual([]);
    }
    expect(await dishOf(withPhoto!)).toBe(old.id);
    expect(await dishOf(inTrash!)).toBeNull();
    // It does not count as an edit, but offline copies notice it.
    const after = await db.client.recipe.findMany({ orderBy: { id: "asc" } });
    expect(after).toEqual(
      before.map((recipe) => ({
        ...recipe,
        version: recipe.version + ((ids as string[]).includes(recipe.id) ? 1 : 0),
      })),
    );
    await cleanUp(new Date(Date.now() + 40 * DAY_MS));
    expect(await dishOf(ids[0]!)).not.toBeNull();
  });

  it("are made only once, however often the button is pressed", async () => {
    await addRecipes(3);
    const id = randomUUID();
    await Promise.all([startRun(id), startRun(id), startRun(), startRun()]);
    service.run(log);
    newService().run(log);
    await finished();
    // A late repetition of the first request.
    await startRun(id);
    await finished();
    expect(api.requests).toHaveLength(3);
  });

  it("are made one after the other, and a single wish goes first", async () => {
    await addRecipes(3);
    const release = holdImages();
    service.run(log);
    await startRun();
    await vi.waitFor(() => expect(api.requests).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.requests).toHaveLength(1);

    const own = randomUUID();
    await start(own);
    await release(2);
    await until(own, "SUCCEEDED");
    expect((await current()).run).toMatchObject({ waiting: 3 });
    await release(1);
    await release(3);
    await release(4);
    expect(await finished()).toMatchObject({ added: 3 });
  });

  it("go on after a restart without paying again for finished ones", async () => {
    await addRecipes(3);
    const release = holdImages();
    service.run(log);
    await startRun();
    await release(1);
    await vi.waitFor(() => expect(api.requests).toHaveLength(2));
    await service.stop();
    api.onRequest = paintedImage;
    newService().run(log);
    expect(await finished()).toMatchObject({ added: 3, failed: 0 });
    // Three images, and the one that the restart has interrupted.
    expect(api.requests).toHaveLength(4);
  });

  it("stop when the user wants, after the one that is being made", async () => {
    const ids = await addRecipes(3);
    const release = holdImages();
    service.run(log);
    await startRun();
    await vi.waitFor(() => expect(api.requests).toHaveLength(1));
    expect((await stopRun()).run).toMatchObject({ waiting: 1 });
    await release(1);
    expect(await finished()).toMatchObject({ missing: 2, added: 1, failed: 0 });
    expect(api.requests).toHaveLength(1);

    // The next run makes only the others.
    api.onRequest = paintedImage;
    await startRun();
    expect(await finished()).toMatchObject({ missing: 0, added: 2 });
    expect(api.requests).toHaveLength(3);
    expect(await Promise.all(ids.map(dishOf))).not.toContain(null);
  });

  it("never replace a photograph that the user has chosen in the meantime", async () => {
    const [first, second] = await addRecipes(2);
    const { asset: own } = await saveImage(db.client, { role: "DISH" }, ["CARD"]);
    const release = holdImages();
    service.run(log);
    await startRun();
    await vi.waitFor(() => expect(api.requests).toHaveLength(1));
    // One while its image is being made, the other before.
    await setDishPhoto(db.client, first!, own.id);
    await setDishPhoto(db.client, second!, own.id);
    await release(1);
    expect(await finished()).toMatchObject({ added: 0, failed: 0 });
    expect(api.requests).toHaveLength(1);
    expect([await dishOf(first!), await dishOf(second!)]).toEqual([own.id, own.id]);
    const [unused] = await db.client.imageGenerationJob.findMany({
      where: { assetId: { not: null } },
    });
    await cleanUp();
    expect(await asset(unused!.assetId!)).toBeNull();
  });

  it("leave the choice to the user who asks in the form of the same recipe", async () => {
    const [recipeId] = await addRecipes(1);
    const release = holdImages();
    service.run(log);
    await startRun();
    await vi.waitFor(() => expect(api.requests).toHaveLength(1));
    // The image on its way is used for both, and paid for once.
    expect(await start(recipeId!)).toHaveLength(1);
    expect((await current()).missing).toBe(0);
    await release(1);
    await until(recipeId!, "SUCCEEDED");
    expect(await dishOf(recipeId!)).toBeNull();
    // Nor does a new run make another one while the user can choose.
    await startRun();
    expect(api.requests).toHaveLength(1);
    await discard(recipeId!);
    expect((await current()).missing).toBe(1);
  });

  it("say what failed, and end at once when no further one can succeed", async () => {
    await addRecipes(3);
    let count = 0;
    api.onRequest = (request) =>
      ++count === 2 ? refusedImage(400, "moderation_blocked") : paintedImage(request);
    service.run(log);
    await startRun();
    expect(await finished()).toMatchObject({
      missing: 1,
      added: 2,
      failed: 1,
      errorCode: "REFUSED",
    });

    await addRecipes(3);
    api.onRequest = () => refusedImage(429, "insufficient_quota");
    await startRun();
    expect(await finished()).toMatchObject({
      missing: 4,
      added: 0,
      failed: 1,
      errorCode: "QUOTA_EXHAUSTED",
    });
    expect(api.requests).toHaveLength(4);
  });

  it("need an authorized device and a key for OpenAI", async () => {
    await addRecipes(1);
    const headers = { origin: ORIGIN };
    const answers = await Promise.all([
      app.inject(RUN),
      app.inject({ method: "POST", url: RUN, headers, payload: { id: randomUUID() } }),
      app.inject({ method: "POST", url: `${RUN}/stop`, headers, payload: {} }),
    ]);
    expect(answers.map(({ statusCode }) => statusCode)).toEqual([401, 401, 401]);
    await app.close();
    app = await newApp();
    expect((await post(RUN, { id: randomUUID() })).statusCode).toBe(503);
    expect(await current()).toEqual({ missing: 1, run: null });
  });
});
