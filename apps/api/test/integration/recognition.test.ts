import { randomUUID } from "node:crypto";
import { createSetupToken } from "@przepisy/database";
import { saveImage, useTestDatabase } from "@przepisy/database/testing";
import { type Recognition, recognitionSchema } from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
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
import { cases } from "../../evaluation/cases";
import { buildApp } from "../../src/app";
import { createPhotoService } from "../../src/photos/photo-service";
import {
  createRecognitionService,
  type RecognitionService,
  type RecognitionTimes,
} from "../../src/recognition/recognition-service";
import {
  answer,
  type FakeOpenAI,
  refused,
  running,
  startFakeOpenAI,
} from "../fake-openai";
import { noStorage } from "../helpers";

/* Whole recognitions, from the request to the saved drafts, with a fake OpenAI. */

const db = useTestDatabase();
const ORIGIN = "https://przepisy.example";
const FAST: RecognitionTimes = {
  claimMs: 60_000,
  pollMs: 10,
  limitMs: 60_000,
  idleMs: 20,
  retryMs: 1,
};

let openai: FakeOpenAI;
let app: FastifyInstance;
let cookies: Record<string, string>;
let services: RecognitionService[] = [];
let storageIsDown = false;
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

/** One process of the API. A second one shows what happens after a restart. */
function newService(times: Partial<RecognitionTimes> = {}) {
  const service = createRecognitionService({
    client: db.client,
    photos: createPhotoService({
      client: db.client,
      storage: {
        ...noStorage,
        read: (key) =>
          storageIsDown
            ? Promise.reject(new Error("the storage is down"))
            : Promise.resolve(Buffer.from(key)),
      },
      maxPixels: 1,
    }),
    reader: openai.reader,
    times: { ...FAST, ...times },
  });
  services.push(service);
  return service;
}

function newApp(recognition?: RecognitionService) {
  return buildApp({
    env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 1 },
    database: { client: db.client, ping: () => Promise.resolve() },
    photos: createPhotoService({ client: db.client, storage: noStorage, maxPixels: 1 }),
    recognition,
    logger: false,
  });
}

let service: RecognitionService;
beforeAll(async () => {
  openai = await startFakeOpenAI();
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
  openai.reset();
  storageIsDown = false;
  vi.clearAllMocks();
  await db.client.importJob.deleteMany();
  service = newService();
  app = await newApp(service);
});
afterEach(async () => {
  await Promise.all(services.map((one) => one.stop()));
  services = [];
  await app.close();
});
afterAll(() => openai.close());

type Source = { kind: "text"; text: string } | { kind: "photos"; photoIds: string[] };
const post = (source: Source, id: string = randomUUID()) =>
  app.inject({
    method: "POST",
    url: "/recognitions",
    cookies,
    headers: { origin: ORIGIN },
    payload: { id, source },
  });
async function start(source: Source, id?: string): Promise<Recognition> {
  const response = await post(source, id);
  expect(response.statusCode, response.body).toBe(200);
  return recognitionSchema.parse(response.json());
}
const startText = (text = "Placek: 3 jajka. Upiec.") => start({ kind: "text", text });

async function read(id: string): Promise<Recognition> {
  const response = await app.inject({ url: `/recognitions/${id}`, cookies });
  expect(response.statusCode, response.body).toBe(200);
  return recognitionSchema.parse(response.json());
}
const until = (id: string, status: Recognition["status"]) =>
  vi.waitFor(
    async () => {
      const job = await read(id);
      expect(job.status).toBe(status);
      return job;
    },
    { timeout: 5_000, interval: 20 },
  );
const row = (id: string) => db.client.importJob.findUniqueOrThrow({ where: { id } });

const newPage = async () =>
  (await saveImage(db.client, {}, ["RECOGNITION", "DISPLAY"])).asset;

const placek = JSON.stringify({
  recipes: [
    {
      name: "Placek",
      ingredientGroups: [{ name: null, ingredients: [{ text: "3 jajka" }] }],
      steps: [{ text: "Upiec." }],
      tips: [],
      sourceImageIndexes: [],
      uncertainties: [],
    },
  ],
  warnings: [],
});

describe("a recognition", () => {
  it.each(cases.map((one) => [one.id, one] as const))(
    "saves the recipes of the case %s for review",
    async (_id, { source, answer: expected }) => {
      const pages =
        "photos" in source ? await Promise.all(source.photos.map(newPage)) : [];
      openai.onFetch = () => answer(JSON.stringify(expected));
      service.run(log);
      const job = await start(
        "text" in source
          ? { kind: "text", text: source.text }
          : { kind: "photos", photoIds: pages.map(({ id }) => id) },
      );
      expect(job).toMatchObject({ drafts: [], errorCode: null });

      const done = await until(job.id, "SUCCEEDED");
      expect(done.warnings).toEqual(expected.warnings);
      expect(done.drafts.map(({ content }) => content.name)).toEqual(
        expected.recipes.map(({ name }) => name),
      );
      for (const [index, draft] of done.drafts.entries()) {
        const { sourceImageIndexes, uncertainties, steps } = expected.recipes[index]!;
        expect(draft.status).toBe("PENDING_REVIEW");
        expect(draft.photoIds).toEqual(sourceImageIndexes.map((page) => pages[page]!.id));
        expect(draft.content.uncertainties.map(({ photoId }) => photoId)).toEqual(
          uncertainties.map(({ sourceImageIndex }) => pages[sourceImageIndex!]!.id),
        );
        expect(draft.content.steps.map(({ text }) => text)).toEqual(
          steps.map(({ text }) => text),
        );
      }

      // The photographs were sent in one request, in their order.
      expect(openai.submitted).toHaveLength(1);
      const images = openai.submitted[0]!.request.input[0]!.content.flatMap(
        ({ image_url: url }) => url ?? [],
      );
      expect(images).toEqual(
        pages.map(({ variants }) => {
          const file = Buffer.from(
            variants.find(({ kind }) => kind === "RECOGNITION")!.storageKey,
          ).toString("base64");
          return `data:image/webp;base64,${file}`;
        }),
      );
      // Nothing is published, and OpenAI keeps no copy.
      expect(await db.client.recipe.count()).toBe(0);
      await vi.waitFor(() => expect(openai.deleted).toEqual([openai.submitted[0]!.id]));
    },
  );

  it("records what it was read with", async () => {
    openai.onFetch = () => answer(placek);
    service.run(log);
    const { id } = await startText();
    await until(id, "SUCCEEDED");
    expect(await row(id)).toMatchObject({
      model: "test-model",
      promptVersion: "2",
      attempts: 1,
    });
  });
});

describe("starting", () => {
  it("is closed to unauthorized devices", async () => {
    const payload = { id: randomUUID(), source: { kind: "text", text: "Placek" } };
    const headers = { origin: ORIGIN };
    const answers = await Promise.all([
      app.inject({ method: "POST", url: "/recognitions", headers, payload }),
      app.inject(`/recognitions/${payload.id}`),
    ]);
    expect(answers.map(({ statusCode }) => statusCode)).toEqual([401, 401]);
    expect(await db.client.importJob.count()).toBe(0);
  });

  it("needs a key for OpenAI, but earlier results do not", async () => {
    const { id } = await startText();
    await app.close();
    app = await newApp();
    const response = await post({ kind: "text", text: "x" });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ error: { code: "RECOGNITION_UNAVAILABLE" } });
    expect((await read(id)).status).toBe("QUEUED");
  });

  it("refuses what cannot be read", async () => {
    const { asset: dish } = await saveImage(db.client, { role: "DISH" }, ["CARD"]);
    const page = await newPage();
    const statuses = [];
    for (const source of [
      { kind: "photos", photoIds: [dish.id] },
      { kind: "photos", photoIds: [randomUUID()] },
      { kind: "photos", photoIds: [] },
      { kind: "photos", photoIds: [page.id, page.id] },
      { kind: "text", text: "  " },
    ] as Source[]) {
      statuses.push((await post(source)).statusCode);
    }
    expect(statuses).toEqual([404, 404, 400, 400, 400]);
  });

  it("does not pay twice for the same photographs in the same order", async () => {
    const [a, b] = [(await newPage()).id, (await newPage()).id];
    const photos = (...photoIds: string[]) => start({ kind: "photos", photoIds });
    const jobs = await Promise.all([photos(a, b), photos(a, b), photos(a, b)]);
    expect(new Set(jobs.map(({ id }) => id)).size).toBe(1);
    expect((await photos(b, a)).id).not.toBe(jobs[0].id);
    expect(await db.client.importJob.count()).toBe(2);
  });

  it("returns a finished result again, until its recipe has been dealt with", async () => {
    openai.onFetch = () => answer(placek);
    service.run(log);
    const { id } = await startText();
    const { drafts } = await until(id, "SUCCEEDED");
    expect((await startText()).id).toBe(id);
    await db.client.importDraft.update({
      where: { id: drafts[0]!.id },
      data: { status: "DISCARDED" },
    });
    expect((await startText()).id).not.toBe(id);
  });

  it("starts anew after a final failure", async () => {
    openai.onSubmit = () => refused(401, "invalid_api_key");
    service.run(log);
    const { id } = await startText();
    await until(id, "FAILED");
    expect((await startText()).id).not.toBe(id);
  });
});

describe("failures", () => {
  it("that may pass are tried again with the same key", async () => {
    let refusals = 2;
    openai.onSubmit = () => (refusals-- > 0 ? refused(503, "overloaded") : null);
    openai.onFetch = () => answer(placek);
    service.run(log);
    const { id } = await startText();
    await until(id, "SUCCEEDED");
    expect((await row(id)).attempts).toBe(3);
    expect(new Set(openai.submitted.map(({ key }) => key)).size).toBe(1);
  });

  it("wait between attempts, visibly", async () => {
    service = newService({ retryMs: 60_000 });
    openai.onSubmit = () => refused(503, "overloaded");
    service.run(log);
    const { id } = await startText();
    const job = await until(id, "RETRYABLE");
    expect(job.errorCode).toBe("SERVICE_UNAVAILABLE");
    const wait = (await row(id)).nextAttemptAt.getTime() - Date.now();
    expect(wait).toBeGreaterThan(50_000);
    expect(openai.submitted).toHaveLength(1);
  });

  it("end after five attempts", async () => {
    openai.onSubmit = () => refused(503, "overloaded");
    service.run(log);
    const { id } = await startText();
    expect((await until(id, "FAILED")).errorCode).toBe("SERVICE_UNAVAILABLE");
    expect(openai.submitted).toHaveLength(5);
  });

  it("of the answer are paid for twice at most, as separate requests", async () => {
    openai.onFetch = () => answer('{"recipes": "Tajny placek"}');
    service.run(log);
    const { id } = await startText();
    expect((await until(id, "FAILED")).errorCode).toBe("RESULT_INVALID");
    expect(openai.submitted).toHaveLength(2);
    expect(new Set(openai.submitted.map(({ key }) => key)).size).toBe(2);
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain("Tajny");
  });

  it.each([
    [
      "REFUSED",
      () =>
        answer("", {
          status: "incomplete",
          incomplete_details: { reason: "content_filter" },
        }),
    ],
    [
      "RESULT_TOO_LONG",
      () =>
        answer("", {
          status: "incomplete",
          incomplete_details: { reason: "max_output_tokens" },
        }),
    ],
  ])("of the kind %s are not repeated", async (errorCode, reply) => {
    openai.onFetch = reply;
    service.run(log);
    const { id } = await startText();
    expect((await until(id, "FAILED")).errorCode).toBe(errorCode);
    expect(openai.submitted).toHaveLength(1);
  });

  it("of the storage cost nothing", async () => {
    storageIsDown = true;
    service.run(log);
    const { id } = await start({ kind: "photos", photoIds: [(await newPage()).id] });
    expect((await until(id, "FAILED")).errorCode).toBe("PHOTO_UNAVAILABLE");
    expect(openai.submitted).toHaveLength(0);
  });

  it("while waiting for the answer do not start it again", async () => {
    let outages = 3;
    openai.onFetch = () => (outages-- > 0 ? refused(502, "bad_gateway") : answer(placek));
    service.run(log);
    const { id } = await startText();
    await until(id, "SUCCEEDED");
    expect(openai.submitted).toHaveLength(1);
    expect((await row(id)).attempts).toBe(1);
  });

  it("cancel a request that takes too long", async () => {
    service = newService({ limitMs: 30 });
    service.run(log);
    const { id } = await startText();
    expect((await until(id, "FAILED")).errorCode).toBe("TIMED_OUT");
    expect(openai.submitted).toHaveLength(2);
    expect(openai.cancelled).toEqual(openai.submitted.map((request) => request.id));
  });

  it("of a long outage keep the request for later", async () => {
    service = newService({ limitMs: 0, retryMs: 60_000 });
    openai.onFetch = () => refused(502, "bad_gateway");
    service.run(log);
    const { id } = await startText();
    await until(id, "RETRYABLE");
    expect((await row(id)).responseId).toBe(openai.submitted[0]!.id);
    expect(openai.cancelled).toEqual([]);
  });
});

describe("a restart", () => {
  it("continues with the same request to OpenAI", async () => {
    service.run(log);
    const { id } = await startText();
    await vi.waitFor(() => expect(openai.fetched.length).toBeGreaterThan(0));
    await service.stop();
    expect(await row(id)).toMatchObject({ status: "QUEUED", attempts: 0, claimId: null });

    openai.onFetch = () => answer(placek);
    newService().run(log);
    await until(id, "SUCCEEDED");
    expect(openai.submitted).toHaveLength(1);
  });

  it("finds jobs that nobody has begun", async () => {
    const { id } = await startText();
    openai.onFetch = () => answer(placek);
    newService().run(log);
    await until(id, "SUCCEEDED");
  });

  describe("after a crash", () => {
    /** Leaves a job as a process does that disappears in the middle of its work. */
    async function crash(data: object, claimedUntil: Date) {
      const { id } = await startText();
      await db.client.importJob.update({
        where: { id },
        data: {
          status: "RUNNING",
          attempts: 1,
          claimId: randomUUID(),
          claimedUntil,
          ...data,
        },
      });
      return id;
    }
    const past = new Date("2020-01-01");
    const submitted = { submissionKey: randomUUID(), submittedAt: new Date() };

    it("continues with the running request", async () => {
      const id = await crash({ ...submitted, responseId: "resp_before" }, past);
      openai.onFetch = () => answer(placek);
      service.run(log);
      await until(id, "SUCCEEDED");
      expect(openai.fetched).toEqual(["resp_before"]);
      expect(openai.submitted).toHaveLength(0);
    });

    it("repeats an uncertain submission with its old key", async () => {
      const id = await crash(submitted, past);
      openai.onFetch = () => answer(placek);
      service.run(log);
      await until(id, "SUCCEEDED");
      expect(openai.submitted.map(({ key }) => key)).toEqual([submitted.submissionKey]);
    });

    it("leaves a job alone while its process may still be working", async () => {
      const id = await crash({}, new Date(Date.now() + 60_000));
      service.run(log);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect((await row(id)).status).toBe("RUNNING");
      expect(openai.submitted).toHaveLength(0);
    });

    it("gives up on a job that has stopped the API again and again", async () => {
      const id = await crash({ attempts: 5 }, past);
      service.run(log);
      expect((await until(id, "FAILED")).errorCode).toBe("INTERRUPTED");
      expect(openai.submitted).toHaveLength(0);
    });
  });

  it("does not let an old process overwrite the work of a new one", async () => {
    openai.onFetch = () => running;
    service.run(log);
    const { id } = await startText();
    await vi.waitFor(() => expect(openai.fetched.length).toBeGreaterThan(0));
    const claimId = randomUUID();
    await db.client.importJob.update({ where: { id }, data: { claimId } });
    openai.onFetch = () => answer(placek);
    await vi.waitFor(() => expect(log.error).toHaveBeenCalled());
    expect(await row(id)).toMatchObject({ status: "RUNNING", claimId });
    expect(await db.client.importDraft.count()).toBe(0);
  });

  it("lets two processes share the jobs without doing one twice", async () => {
    openai.onFetch = () => answer(placek);
    const ids: string[] = [];
    for (let number = 0; number < 8; number++) {
      ids.push((await startText(`Placek ${number}: 3 jajka`)).id);
    }
    service.run(log);
    newService().run(log);
    for (const id of ids) await until(id, "SUCCEEDED");
    expect(openai.submitted).toHaveLength(8);
  });
});

it("keeps the photographs of a recognition from being cleaned up", async () => {
  const { asset } = await saveImage(db.client, { expiresAt: new Date("2020-01-01") }, [
    "RECOGNITION",
    "DISPLAY",
  ]);
  await start({ kind: "photos", photoIds: [asset.id] });
  const photos = createPhotoService({
    client: db.client,
    storage: noStorage,
    maxPixels: 1,
  });
  await photos.cleanUp(() => undefined);
  expect(await db.client.mediaAsset.count({ where: { id: asset.id } })).toBe(1);
});
