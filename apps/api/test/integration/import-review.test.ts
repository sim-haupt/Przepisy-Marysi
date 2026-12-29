import { randomUUID } from "node:crypto";
import { createSetupToken, getRecipe } from "@przepisy/database";
import { saveImage, sha256, useTestDatabase } from "@przepisy/database/testing";
import {
  type ImportDraftContent,
  type RecipeInput,
  type Recognition,
  recognitionSchema,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { createPhotoService } from "../../src/photos/photo-service";
import { createRecognitionService } from "../../src/recognition/recognition-service";
import { type FakeOpenAI, startFakeOpenAI } from "../fake-openai";
import { noStorage } from "../helpers";

/* From drafts that the AI has left to recipes in the cookbook, through the real routes. */

const db = useTestDatabase();
const ORIGIN = "https://przepisy.example";

let app: FastifyInstance;
let openai: FakeOpenAI;
let cookies: Record<string, string>;

beforeAll(async () => {
  openai = await startFakeOpenAI();
  const photos = createPhotoService({
    client: db.client,
    storage: noStorage,
    maxPixels: 1,
  });
  app = await buildApp({
    env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 1 },
    database: { client: db.client, ping: () => Promise.resolve() },
    photos,
    // Never started, so every job stays as the test has made it.
    recognition: createRecognitionService({
      client: db.client,
      photos,
      reader: openai.reader,
    }),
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
beforeEach(async () => {
  await db.client.importJob.deleteMany();
  await db.client.recipe.deleteMany();
});
afterAll(async () => {
  await app.close();
  await openai.close();
});

const send = (method: "POST" | "PUT", path: string, payload: object = {}) =>
  app.inject({ method, url: path, cookies, headers: { origin: ORIGIN }, payload });

async function ok(request: ReturnType<typeof send>): Promise<Recognition> {
  const response = await request;
  expect(response.statusCode, response.body).toBe(200);
  return recognitionSchema.parse(response.json());
}
async function refusal(request: ReturnType<typeof send>): Promise<unknown> {
  const response = await request;
  return [response.statusCode, response.json<{ error: { code: string } }>().error.code];
}

const line = (text: string) => ({ id: randomUUID(), text });
const doubt = (lineId: string) => ({
  id: randomUUID(),
  part: "ingredient" as const,
  lineId,
  photoId: null,
  originalFragment: "[?] g mąki",
  suggestedReading: null,
  reason: "Niewyraźna liczba.",
});

function found(name: string, ingredient = `300 g ${name}`): ImportDraftContent {
  return {
    name,
    ingredientGroups: [{ id: randomUUID(), name: null, ingredients: [line(ingredient)] }],
    steps: [line(`Upiec: ${name}.`)],
    tips: [],
    uncertainties: [],
    problems: [],
  };
}
function uncertain(name: string): ImportDraftContent {
  const content = found(name, "[?] g mąki");
  const { id } = content.ingredientGroups[0]!.ingredients[0]!;
  return { ...content, uncertainties: [doubt(id)] };
}

const newPage = async () =>
  (await saveImage(db.client, { expiresAt: new Date("2100-01-01") }, ["DISPLAY"])).asset
    .id;

/** A finished job with one draft for each recipe. All of them share the photographs. */
async function addJob(
  contents: ImportDraftContent[],
  photoIds: string[] = [],
  data = {},
) {
  const media = {
    create: photoIds.map((assetId, position) => ({ assetId, position })),
  };
  const job = await db.client.importJob.create({
    data: {
      fingerprint: sha256(randomUUID()),
      sourceText: photoIds.length > 0 ? null : "tekst",
      status: "SUCCEEDED",
      finishedAt: new Date(),
      media,
      drafts: {
        create: contents.map((content, position) => ({ content, position, media })),
      },
      ...data,
    },
    include: { drafts: { orderBy: { position: "asc" } } },
  });
  return { id: job.id, drafts: job.drafts.map(({ id }) => id) };
}

function reviewed(
  { name, ingredientGroups, steps }: ImportDraftContent,
  changes: Partial<RecipeInput> = {},
): RecipeInput {
  return {
    name: name!,
    ingredientGroups,
    steps,
    tips: [],
    personalNotes: null,
    categoryIds: [],
    tags: [],
    dishPhotoId: null,
    originalPhotoIds: [],
    ...changes,
  };
}
const review = (
  job: string,
  draft: string,
  recipe: RecipeInput,
  settled: string[] = [],
) => send("PUT", `/recognitions/${job}/drafts/${draft}/review`, { recipe, settled });
const save = (job: string, draftIds: string[], allowSimilar = false) =>
  send("POST", `/recognitions/${job}/save`, { draftIds, allowSimilar });
const statuses = ({ drafts }: Recognition) => drafts.map(({ status }) => status);
const read = async (id: string) =>
  recognitionSchema.parse(
    (await app.inject({ url: `/recognitions/${id}`, cookies })).json(),
  );

describe("a review", () => {
  it("is needed before anything is published", async () => {
    const [sernik, makowiec] = [found("Sernik"), found("Makowiec")];
    const { id, drafts } = await addJob([sernik, makowiec]);
    expect(await refusal(save(id, drafts))).toEqual([400, "VALIDATION_FAILED"]);
    await ok(review(id, drafts[0]!, reviewed(sernik)));
    // One reviewed recipe does not take the other one along.
    expect(await refusal(save(id, drafts))).toEqual([400, "VALIDATION_FAILED"]);
    expect(await db.client.recipe.count()).toBe(0);
    // The database refuses it too, whoever asks.
    await expect(
      db.client.importDraft.update({
        where: { id: drafts[1]! },
        data: { status: "SAVED" },
      }),
    ).rejects.toThrow("import_draft_saved_after_review");
  });

  it("is refused while something uncertain is not settled", async () => {
    const content = uncertain("Placek");
    const { id, drafts } = await addJob([content]);
    const recipe = reviewed(content);
    expect(await refusal(review(id, drafts[0]!, recipe))).toEqual([
      400,
      "VALIDATION_FAILED",
    ]);
    const settled = content.uncertainties.map((one) => one.id);
    const { drafts: after } = await ok(review(id, drafts[0]!, recipe, settled));
    expect(after[0]).toMatchObject({ review: recipe, content, status: "PENDING_REVIEW" });
    expect(await db.client.recipe.count()).toBe(0);
  });

  it("is refused for an incomplete recipe", async () => {
    const content = found("Sernik");
    const { id, drafts } = await addJob([content]);
    expect(
      await refusal(review(id, drafts[0]!, reviewed(content, { ingredientGroups: [] }))),
    ).toEqual([400, "VALIDATION_FAILED"]);
  });

  it("is accepted for a recipe without preparation steps", async () => {
    const content = { ...found("Kompot"), steps: [] };
    const { id, drafts } = await addJob([content]);
    const recipe = reviewed(content);
    expect(recipe.steps).toEqual([]);
    const { drafts: after } = await ok(review(id, drafts[0]!, recipe));
    expect(after[0]).toMatchObject({ review: recipe });
  });

  it("is closed to unauthorized devices, like everything here", async () => {
    const { id, drafts } = await addJob([found("Sernik")]);
    const base = `/recognitions/${id}`;
    const payload = { draftIds: drafts, allowSimilar: true };
    const headers = { origin: ORIGIN };
    const answers = await Promise.all([
      app.inject("/recognitions"),
      ...["retry", "close", "drafts", "save"].map((path) =>
        app.inject({ method: "POST", url: `${base}/${path}`, headers, payload }),
      ),
      ...["review", "exclusion"].map((path) =>
        app.inject({
          method: "PUT",
          url: `${base}/drafts/${drafts[0]}/${path}`,
          headers,
          payload,
        }),
      ),
    ]);
    expect(answers.map(({ statusCode }) => statusCode)).toEqual(Array(7).fill(401));
  });
});

describe("saving", () => {
  it("publishes the reviewed text once, also when the request is repeated", async () => {
    const page = await newPage();
    const content = found("Sernik");
    const { id, drafts } = await addJob([content], [page]);
    const recipe = reviewed(content, {
      name: "Sernik babci",
      personalNotes: "Od babci.",
      tags: ["Święta"],
      originalPhotoIds: [page],
    });
    await ok(review(id, drafts[0]!, recipe));
    const answers = await Promise.all([save(id, drafts), save(id, drafts)]);
    for (const response of answers) {
      expect(response.json()).toMatchObject({
        status: "saved",
        recipes: [
          {
            id: drafts[0],
            name: "Sernik babci",
            tags: ["Święta"],
            personalNotes: "Od babci.",
          },
        ],
        recognition: { drafts: [{ status: "SAVED", recipeId: drafts[0], content }] },
      });
    }
    expect(await db.client.recipe.count()).toBe(1);
    // The photograph belongs to the cookbook now and has no last day any more.
    expect(
      await db.client.mediaAsset.findUniqueOrThrow({ where: { id: page } }),
    ).toMatchObject({ expiresAt: null });
    expect(await refusal(review(id, drafts[0]!, recipe))).toEqual([
      409,
      "VERSION_CONFLICT",
    ]);
  });

  it("saves several recipes that share one photograph", async () => {
    const page = await newPage();
    const contents = [found("Sernik"), found("Rosół")];
    const { id, drafts } = await addJob(contents, [page]);
    for (const [index, content] of contents.entries()) {
      await ok(
        review(id, drafts[index]!, reviewed(content, { originalPhotoIds: [page] })),
      );
    }
    expect((await save(id, drafts)).json()).toMatchObject({ status: "saved" });
    for (const draft of drafts) {
      const { originalPhotos } = await getRecipe(db.client, draft);
      expect(originalPhotos.map((photo) => photo.id)).toEqual([page]);
    }
    expect(await db.client.mediaAsset.count({ where: { id: page } })).toBe(1);
  });

  it("saves all or nothing", async () => {
    const contents = [found("Sernik"), found("Rosół")];
    const { id, drafts } = await addJob(contents);
    await ok(review(id, drafts[0]!, reviewed(contents[0]!, { tags: ["Nowy"] })));
    // The photograph of the dish has disappeared since.
    await ok(
      review(id, drafts[1]!, reviewed(contents[1]!, { dishPhotoId: randomUUID() })),
    );
    expect(await refusal(save(id, drafts))).toEqual([404, "NOT_FOUND"]);
    expect(await db.client.recipe.count()).toBe(0);
    expect(await db.client.tag.count({ where: { name: "Nowy" } })).toBe(0);
    expect(statuses(await read(id))).toEqual(["PENDING_REVIEW", "PENDING_REVIEW"]);
  });

  it("asks about similar recipes in the cookbook and in the same import", async () => {
    const contents = [found("Sernik"), found("Sernik"), found("Rosół")];
    const first = await addJob([contents[0]!]);
    await ok(review(first.id, first.drafts[0]!, reviewed(contents[0]!)));
    await save(first.id, first.drafts);

    const { id, drafts } = await addJob(contents);
    for (const [index, content] of contents.entries()) {
      await ok(review(id, drafts[index]!, reviewed(content)));
    }
    const similar = (draft: string) => ({
      draftId: draft,
      name: "Sernik",
      recipes: [expect.objectContaining({ id: first.drafts[0] })],
      drafts: ["Sernik"],
    });
    expect((await save(id, drafts)).json()).toEqual({
      status: "similar",
      similar: [similar(drafts[0]!), similar(drafts[1]!)],
    });
    expect(await db.client.recipe.count()).toBe(1);
    expect((await save(id, drafts, true)).json()).toMatchObject({ status: "saved" });
    expect(await db.client.recipe.count()).toBe(4);
  });

  it("leaves out a category that was deleted after the review", async () => {
    const category = await db.client.category.create({
      data: { name: "Chwilowa", normalizedName: "chwilowa", position: 999 },
    });
    const content = found("Sernik");
    const { id, drafts } = await addJob([content]);
    await ok(review(id, drafts[0]!, reviewed(content, { categoryIds: [category.id] })));
    await db.client.category.delete({ where: { id: category.id } });
    expect((await save(id, drafts)).json()).toMatchObject({
      status: "saved",
      recipes: [{ categoryIds: [] }],
    });
  });
});

describe("merging and splitting", () => {
  const replace = (id: string, body: object) =>
    send("POST", `/recognitions/${id}/drafts`, { settled: [], ...body });
  const draft = (content: ImportDraftContent, photoIds: string[] = []) => ({
    id: randomUUID(),
    photoIds,
    content,
  });

  it("puts the new recipe in the place of the old ones, with their photographs", async () => {
    const pages = [await newPage(), await newPage()];
    const contents = [found("A"), found("B"), found("C"), found("D")];
    const { id, drafts } = await addJob(contents, pages);
    const merged = draft(found("B i C"), pages);
    const body = { replaces: [drafts[1], drafts[2]], drafts: [merged] };
    const after = await ok(replace(id, body));
    expect(after.drafts.map(({ content }) => content.name)).toEqual(["A", "B i C", "D"]);
    expect(after.drafts[1]).toMatchObject({
      id: merged.id,
      photoIds: pages,
      review: null,
    });
    // The answer got lost, and the request comes again.
    expect(await ok(replace(id, body))).toEqual(after);
    // What the AI has read is still there.
    expect(await db.client.importDraft.count({ where: { status: "REPLACED" } })).toBe(2);

    const halves = [draft(found("B"), pages), draft(found("C"), pages)];
    const split = await ok(replace(id, { replaces: [merged.id], drafts: halves }));
    expect(split.drafts.map(({ content }) => content.name)).toEqual(["A", "B", "C", "D"]);
    expect(split.drafts.map(({ photoIds }) => photoIds)).toEqual(Array(4).fill(pages));
  });

  it("does not lose an uncertainty on the way", async () => {
    const content = uncertain("Placek");
    const { id, drafts } = await addJob([content]);
    const halves = [draft(found("A")), draft(found("B"))];
    const body = { replaces: drafts, drafts: halves };
    expect(await refusal(replace(id, body))).toEqual([400, "VALIDATION_FAILED"]);
    expect(statuses(await read(id))).toEqual(["PENDING_REVIEW"]);
    const settled = content.uncertainties.map((one) => one.id);
    await ok(replace(id, { ...body, settled }));
  });

  it("needs a new review, and refuses recipes that are saved already", async () => {
    const contents = [found("Sernik"), found("Rosół")];
    const { id, drafts } = await addJob(contents);
    await ok(review(id, drafts[0]!, reviewed(contents[0]!)));
    await save(id, [drafts[0]!]);
    const merged = draft(found("Razem"));
    expect(await refusal(replace(id, { replaces: drafts, drafts: [merged] }))).toEqual([
      409,
      "VERSION_CONFLICT",
    ]);
    const halves = [draft(found("A")), draft(found("B"))];
    await ok(replace(id, { replaces: [drafts[1]], drafts: halves }));
    expect(await refusal(save(id, [halves[0]!.id]))).toEqual([400, "VALIDATION_FAILED"]);
  });

  it("adds a recipe by hand to a job that has failed", async () => {
    const page = await newPage();
    const { id } = await addJob([], [page], { status: "FAILED", errorCode: "REFUSED" });
    const empty = { ...found("x"), name: null, ingredientGroups: [], steps: [] };
    const after = await ok(replace(id, { replaces: [], drafts: [draft(empty, [page])] }));
    expect(after.drafts).toHaveLength(1);
    expect(await refusal(replace(id, { replaces: [], drafts: [draft(empty)] }))).toEqual([
      409,
      "VERSION_CONFLICT",
    ]);
    expect(await refusal(send("POST", `/recognitions/${id}/retry`))).toEqual([
      409,
      "VERSION_CONFLICT",
    ]);
  });

  it("does not read the same photographs again afterwards", async () => {
    const { id } = await ok(
      send("POST", "/recognitions", {
        id: randomUUID(),
        source: { kind: "text", text: "Dwa placki" },
      }),
    );
    await db.client.importJob.update({
      where: { id },
      data: {
        status: "SUCCEEDED",
        finishedAt: new Date(),
        drafts: { create: { position: 0, content: found("A") } },
      },
    });
    const { drafts } = await read(id);
    const halves = [draft(found("A")), draft(found("B"))];
    await ok(replace(id, { replaces: [drafts[0]!.id], drafts: halves }));
    const source = { kind: "text", text: "Dwa placki" };
    expect(
      (await ok(send("POST", "/recognitions", { id: randomUUID(), source }))).id,
    ).toBe(id);
    await ok(send("POST", `/recognitions/${id}/close`));
    const again = await ok(send("POST", "/recognitions", { id: randomUUID(), source }));
    expect(again.id).not.toBe(id);
  });
});

describe("unfinished imports", () => {
  const open = async () =>
    (await app.inject({ url: "/recognitions", cookies }))
      .json<{ recognitions: Recognition[] }>()
      .recognitions.map(({ id }) => id);

  it("are listed until every recipe is saved or left out", async () => {
    const contents = [found("Sernik"), found("Rosół")];
    const { id, drafts } = await addJob(contents);
    const failed = await addJob([], [], { status: "FAILED", errorCode: "REFUSED" });
    expect((await open()).toSorted()).toEqual([id, failed.id].toSorted());
    await ok(send("POST", `/recognitions/${failed.id}/close`));
    expect(await open()).toEqual([id]);

    await ok(review(id, drafts[0]!, reviewed(contents[0]!)));
    await save(id, [drafts[0]!]);
    expect(await open()).toEqual([id]);
    const exclusion = `/recognitions/${id}/drafts/${drafts[1]}/exclusion`;
    await ok(send("PUT", exclusion, { isExcluded: true }));
    expect(await open()).toEqual([]);
    await ok(send("PUT", exclusion, { isExcluded: false }));
    expect(await open()).toEqual([id]);
    const saved = `/recognitions/${id}/drafts/${drafts[0]}/exclusion`;
    expect(await refusal(send("PUT", saved, { isExcluded: true }))).toEqual([
      409,
      "VERSION_CONFLICT",
    ]);
    expect(statuses(await ok(send("POST", `/recognitions/${id}/close`)))).toEqual([
      "SAVED",
      "DISCARDED",
    ]);
  });

  it("are queued again after a failure, under the same address", async () => {
    const { id } = await addJob([], [], {
      status: "FAILED",
      errorCode: "TIMED_OUT",
      attempts: 2,
    });
    expect(await ok(send("POST", `/recognitions/${id}/retry`))).toMatchObject({
      id,
      status: "QUEUED",
      errorCode: null,
    });
    // A second press does no harm.
    expect((await ok(send("POST", `/recognitions/${id}/retry`))).status).toBe("QUEUED");
  });
});
