import {
  createRecipe,
  createSetupToken,
  createTag,
  deleteTag,
  listCategories,
  moveRecipeToTrash,
  revokeDevice,
  setFavourite,
} from "@przepisy/database";
import { content, useTestDatabase } from "@przepisy/database/testing";
import {
  collectionStateEndpoint,
  COPIED_RECIPES_PER_REQUEST,
  copiedRecipesEndpoint,
  recipeDetailsSchema,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { noPhotos } from "../helpers";

const db = useTestDatabase();
const ORIGIN = "https://przepisy.example";
const UNKNOWN_ID = "0198f1f4-0000-7000-8000-000000000001";

let app: FastifyInstance;

async function authorize(name: string) {
  const { token } = await createSetupToken(db.client, name);
  const response = await app.inject({
    method: "POST",
    url: "/device-session",
    headers: { origin: ORIGIN },
    payload: { token },
  });
  return Object.fromEntries(response.cookies.map(({ name, value }) => [name, value]));
}

let cookies: Record<string, string>;

beforeAll(async () => {
  app = await buildApp({
    ...noPhotos(db.client),
    env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 1 },
    database: { client: db.client, ping: () => Promise.resolve() },
    logger: false,
  });
  cookies = await authorize("Tablet");
});
afterAll(() => app.close());
beforeEach(async () => {
  await db.client.recipe.deleteMany();
  await db.client.tag.deleteMany();
});

const get = (url: string) => app.inject({ url, cookies });
const state = async () =>
  collectionStateEndpoint.response.parse((await get("/offline-copy")).json());
const load = (...ids: string[]) =>
  get(`/offline-copy/recipes?${ids.map((id) => `id=${id}`).join("&")}`);

it("names every recipe of the collection with its version, and the labels", async () => {
  const [category] = await listCategories(db.client);
  const tag = await createTag(db.client, "Wigilia");
  const recipe = await createRecipe(
    db.client,
    content({ categoryIds: [category!.id], tagIds: [tag.id] }),
    "PUBLISHED",
  );
  await createRecipe(db.client, content(), "DRAFT");

  const first = await state();
  expect(first.recipes).toEqual([{ id: recipe.id, version: 1 }]);
  expect(first.categories[0]).toEqual({
    id: category!.id,
    name: category!.name,
    recipeCount: 1,
  });
  expect(first.tags).toEqual([{ id: tag.id, name: "Wigilia" }]);

  // Changes that are not edits of the text have to reach the copies as well.
  await setFavourite(db.client, recipe.id, true);
  expect((await state()).recipes).toEqual([{ id: recipe.id, version: 2 }]);
  await deleteTag(db.client, tag.id);
  expect(await state()).toMatchObject({
    recipes: [{ id: recipe.id, version: 3 }],
    tags: [],
  });
});

it("leaves out what was deleted, in the list and among the recipes", async () => {
  const kept = await createRecipe(db.client, content({ name: "Zostaje" }), "PUBLISHED");
  const gone = await createRecipe(db.client, content({ name: "Znika" }), "PUBLISHED");
  await moveRecipeToTrash(db.client, gone.id);
  expect((await state()).recipes.map(({ id }) => id)).toEqual([kept.id]);
  const response = await load(kept.id, gone.id, UNKNOWN_ID);
  const { recipes } = copiedRecipesEndpoint.response.parse(response.json());
  expect(recipes.map(({ name }) => name)).toEqual(["Zostaje"]);
});

it("answers with the same recipe as its own page, and with its date", async () => {
  const recipe = await createRecipe(
    db.client,
    content({ personalNotes: "Od babci", tips: ["Podawać na zimno."] }),
    "PUBLISHED",
  );
  const { recipes } = copiedRecipesEndpoint.response.parse(
    (await load(recipe.id)).json(),
  );
  const { createdAt, ...details } = recipes[0]!;
  expect(createdAt).toBe(recipe.createdAt.toISOString());
  expect(details).toEqual(
    recipeDetailsSchema.parse((await get(`/recipes/${recipe.id}`)).json()),
  );
});

it("limits how much is asked for at once", async () => {
  expect((await get("/offline-copy/recipes")).statusCode).toBe(400);
  const ids = Array.from({ length: COPIED_RECIPES_PER_REQUEST + 1 }, () => UNKNOWN_ID);
  expect((await load(...ids)).statusCode).toBe(400);
  expect((await load(...ids.slice(1))).statusCode).toBe(200);
});

it("gives nothing to strangers and to revoked devices, and no cache keeps it", async () => {
  await createRecipe(db.client, content(), "PUBLISHED");
  expect((await get("/offline-copy")).headers["cache-control"]).toBe("no-store");
  expect((await app.inject({ url: "/offline-copy" })).statusCode).toBe(401);

  const lost = await authorize("Zgubiony telefon");
  const ask = (url: string) => app.inject({ url, cookies: lost });
  expect((await ask("/offline-copy")).statusCode).toBe(200);
  const device = await db.client.authorizedDevice.findFirstOrThrow({
    where: { name: "Zgubiony telefon" },
  });
  await revokeDevice(db.client, device.id);
  for (const url of ["/offline-copy", `/offline-copy/recipes?id=${UNKNOWN_ID}`]) {
    const response = await ask(url);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: { code: "DEVICE_NOT_AUTHORIZED" } });
  }
});
