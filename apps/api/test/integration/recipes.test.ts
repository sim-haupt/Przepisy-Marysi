import {
  createRecipe,
  createSetupToken,
  listCategories,
  moveRecipeToTrash,
} from "@przepisy/database";
import { content, useTestDatabase } from "@przepisy/database/testing";
import {
  categoriesEndpoint,
  errorResponseSchema,
  recipesEndpoint,
  recipeSummarySchema,
  RECIPES_PER_PAGE,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { fixtureRecipes } from "../../src/cli/fixture-recipes";
import { runFixtures } from "../../src/cli/run-fixtures";

const db = useTestDatabase();
const ORIGIN = "https://przepisy.example";
const UNKNOWN_ID = "0198f1f4-0000-7000-8000-000000000001";

let app: FastifyInstance;
let cookies: Record<string, string>;

beforeAll(async () => {
  app = await buildApp({
    env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN] },
    database: { client: db.client, ping: () => Promise.resolve() },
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
  await db.client.recipe.deleteMany();
});

const get = (url: string) => app.inject({ url, cookies });
const mark = (id: string, payload: object) =>
  app.inject({
    method: "PUT",
    url: `/recipes/${id}/favourite`,
    cookies,
    headers: { origin: ORIGIN },
    payload,
  });
async function list(query = "") {
  const response = await get(`/recipes${query}`);
  expect(response.statusCode).toBe(200);
  return recipesEndpoint.response.parse(response.json());
}

it("answers an empty collection", async () => {
  expect(await list()).toEqual({ recipes: [], total: 0 });
});

it("shows only what a card needs, and nothing to strangers", async () => {
  const [category] = await listCategories(db.client);
  const { id } = await createRecipe(
    db.client,
    content({ personalNotes: "tajne", categoryIds: [category!.id] }),
    "PUBLISHED",
  );
  const summary = {
    id,
    name: "Placek testowy",
    isFavourite: false,
    categories: [category!.name],
    photoUrl: null,
  };
  expect((await get("/recipes")).json()).toEqual({ recipes: [summary], total: 1 });
  expect((await get(`/recipes/${id}`)).json()).toEqual(summary);

  for (const url of ["/recipes", `/recipes/${id}`, "/categories"]) {
    expect((await app.inject({ url })).statusCode).toBe(401);
  }
});

it("combines search, categories, order and parts of the list", async () => {
  const categories = await listCategories(db.client);
  for (let i = 0; i < RECIPES_PER_PAGE + 2; i++) {
    const name = `Zupa ${String(i).padStart(2, "0")}`;
    const categoryIds = [categories[i % 2]!.id];
    await createRecipe(db.client, content({ name, categoryIds }), "PUBLISHED");
  }
  const first = await list("?order=name");
  expect(first.recipes).toHaveLength(RECIPES_PER_PAGE);
  expect(first.recipes[0]!.name).toBe("Zupa 00");
  const rest = await list(`?order=name&offset=${RECIPES_PER_PAGE}`);
  expect(rest).toMatchObject({ total: 26, recipes: [{ name: "Zupa 24" }, {}] });

  expect((await list(`?category=${categories[0]!.id}`)).total).toBe(13);
  const both = `?category=${categories[0]!.id}&category=${categories[1]!.id}`;
  expect((await list(both)).total).toBe(26);
  expect((await list(`${both}&search=zupa%2007`)).recipes).toHaveLength(1);

  const answer = categoriesEndpoint.response.parse((await get("/categories")).json());
  expect(answer.categories.filter(({ isUsed }) => isUsed)).toHaveLength(2);
  expect(answer.categories).toHaveLength(categories.length);
});

it("marks and unmarks a favourite", async () => {
  const { id } = await createRecipe(db.client, content(), "PUBLISHED");
  const marked = await mark(id, { isFavourite: true });
  expect(recipeSummarySchema.parse(marked.json()).isFavourite).toBe(true);
  expect((await list("?favourites=true")).total).toBe(1);
  await mark(id, { isFavourite: false });
  expect((await list("?favourites=true")).total).toBe(0);
});

it("does not find drafts, recipes in the trash and unknown ones", async () => {
  const draft = await createRecipe(db.client, content());
  const trashed = await createRecipe(db.client, content(), "PUBLISHED");
  await moveRecipeToTrash(db.client, trashed.id);
  for (const id of [draft.id, trashed.id, UNKNOWN_ID]) {
    const response = await get(`/recipes/${id}`);
    expect(response.statusCode).toBe(404);
    expect(errorResponseSchema.parse(response.json()).error.code).toBe("NOT_FOUND");
  }
  expect((await mark(UNKNOWN_ID, { isFavourite: true })).statusCode).toBe(404);
});

it("rejects invalid requests", async () => {
  for (const url of [
    "/recipes?category=zupy",
    "/recipes?order=random",
    "/recipes?offset=-1",
    `/recipes?search=${"a".repeat(201)}`,
    "/recipes/1",
  ]) {
    expect((await get(url)).statusCode, url).toBe(400);
  }
  expect((await mark(UNKNOWN_ID, {})).statusCode).toBe(400);
});

it("adds and removes example recipes only in a local development database", async () => {
  const run = (command: string, env = {}) =>
    runFixtures([command], {
      db: db.client,
      env: { NODE_ENV: "development", DATABASE_URL: db.url, ...env },
      write: () => undefined,
    });
  await createRecipe(db.client, content({ name: "Prawdziwy" }), "PUBLISHED");

  expect(await run("add", { NODE_ENV: "production" })).toBe(1);
  expect(await run("add", { DATABASE_URL: "postgresql://a:b@db.example/x" })).toBe(1);
  expect((await list()).total).toBe(1);

  expect(await run("add")).toBe(0);
  expect(await run("add")).toBe(0);
  expect((await list()).total).toBe(fixtureRecipes.length + 1);
  expect(await run("remove")).toBe(0);
  expect((await list()).recipes.map(({ name }) => name)).toEqual(["Prawdziwy"]);
});
