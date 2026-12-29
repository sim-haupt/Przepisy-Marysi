import { randomUUID } from "node:crypto";
import {
  createRecipe,
  createSetupToken,
  ensureTags,
  listCategories,
  moveRecipeToTrash,
} from "@przepisy/database";
import { content, useTestDatabase } from "@przepisy/database/testing";
import {
  categoriesEndpoint,
  createRecipeEndpoint,
  errorResponseSchema,
  recipeDetailsSchema,
  recipesEndpoint,
  recipeSummarySchema,
  RECIPES_PER_PAGE,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { fixtureRecipes } from "../../src/cli/fixture-recipes";
import { runFixtures } from "../../src/cli/run-fixtures";
import { noPhotos } from "../helpers";

const db = useTestDatabase();
const ORIGIN = "https://przepisy.example";
const UNKNOWN_ID = "0198f1f4-0000-7000-8000-000000000001";

let app: FastifyInstance;
let cookies: Record<string, string>;

beforeAll(async () => {
  app = await buildApp({
    ...noPhotos(db.client),
    env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 1 },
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
    dishPhoto: null,
  };
  expect((await get("/recipes")).json()).toEqual({ recipes: [summary], total: 1 });
  expect((await get(`/recipes/${id}`)).json()).toMatchObject({
    ...summary,
    version: 1,
    personalNotes: "tajne",
    ingredientGroups: [{ name: null, ingredients: [{ text: "300 g mąki pszennej" }] }],
    steps: [{ text: "Wymieszać." }],
  });

  for (const url of ["/recipes", `/recipes/${id}`, "/categories", "/tags"]) {
    expect((await app.inject({ url })).statusCode).toBe(401);
  }
  for (const [method, url] of [
    ["POST", "/recipes"],
    ["PUT", `/recipes/${id}`],
  ] as const) {
    const response = await app.inject({
      method,
      url,
      headers: { origin: ORIGIN },
      payload: {},
    });
    expect(response.statusCode).toBe(401);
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
  expect(answer.categories.filter(({ recipeCount }) => recipeCount === 13)).toHaveLength(
    2,
  );
  expect(answer.categories).toHaveLength(categories.length);
});

it("filters by tags and suggests while typing", async () => {
  const [tag, other] = await ensureTags(db.client, ["Jabłkowe", "Wigilia"]);
  const add = (name: string, tagId: string, ingredient: string) => {
    const ingredientGroups = [{ name: null, ingredients: [ingredient] }];
    const recipe = content({ name, tagIds: [tagId], ingredientGroups });
    return createRecipe(db.client, recipe, "PUBLISHED");
  };
  const { id } = await add("Jabłecznik", tag!, "1 kg jabłek");
  await add("Barszcz", other!, "2 buraki");
  expect((await list(`?tag=${tag}`)).recipes).toMatchObject([{ id }]);
  expect((await list(`?tag=${tag}&tag=${other}`)).total).toBe(2);
  expect((await get("/recipes?tag=1")).statusCode).toBe(400);

  const url = "/search-suggestions?text=jab";
  expect((await get(url)).json()).toEqual({
    recipes: [{ id, name: "Jabłecznik" }],
    ingredients: ["Jabłka"],
    tags: [{ id: tag, name: "Jabłkowe" }],
  });
  expect((await get("/search-suggestions")).statusCode).toBe(400);
  expect((await app.inject({ url })).statusCode).toBe(401);
  await db.client.tag.deleteMany();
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

const input = (changes: object = {}) => ({
  name: "Babka drożdżowa",
  personalNotes: null,
  ingredientGroups: [{ name: null, ingredients: [{ text: "500 g mąki" }] }],
  steps: [{ text: "Zagnieść." }],
  tips: [],
  categoryIds: [],
  tags: [],
  dishPhotoId: null,
  originalPhotoIds: [],
  ...changes,
});
const send = (method: "POST" | "PUT", url: string, payload: object) =>
  app.inject({ method, url, cookies, headers: { origin: ORIGIN }, payload });
const add = (recipe: object, { id = `${randomUUID()}`, allowSimilar = false } = {}) =>
  send("POST", "/recipes", { id, recipe, allowSimilar });

async function added(recipe: object) {
  const answer = createRecipeEndpoint.response.parse((await add(recipe)).json());
  if (answer.status !== "saved") throw new Error("The recipe was not saved");
  return answer.recipe;
}

it("saves a new recipe with its tags, and returns it on every later request", async () => {
  const [category] = await listCategories(db.client);
  const recipe = await added(
    input({
      ingredientGroups: [
        { name: null, ingredients: [{ text: " 500 g mąki " }, { text: "sól" }] },
        { name: "Lukier", ingredients: [{ text: "cukier puder" }] },
      ],
      tips: ["Zimne masło."],
      personalNotes: "Od cioci.",
      categoryIds: [category!.id],
      tags: ["Wielkanoc", "wielkanoc "],
    }),
  );
  expect(recipe).toMatchObject({
    name: "Babka drożdżowa",
    version: 1,
    categories: [category!.name],
    categoryIds: [category!.id],
    tags: [expect.stringMatching(/^wielkanoc$/i)],
    tips: ["Zimne masło."],
    personalNotes: "Od cioci.",
    ingredientGroups: [
      { ingredients: [{ text: "500 g mąki" }, { text: "sól" }] },
      { name: "Lukier" },
    ],
  });
  expect((await get(`/recipes/${recipe.id}`)).json()).toEqual(recipe);
  expect((await get("/tags")).json()).toMatchObject({
    tags: [{ name: recipe.tags[0] }],
  });
});

it("creates one recipe from repeated and simultaneous requests", async () => {
  const id = randomUUID();
  const answers = await Promise.all([1, 2, 3].map(() => add(input(), { id })));
  answers.push(await add(input(), { id }));
  for (const answer of answers) {
    expect(answer.json()).toMatchObject({ status: "saved", recipe: { id, version: 1 } });
  }
  expect((await list()).total).toBe(1);
});

it("asks before it saves a recipe that may exist already", async () => {
  const first = await added(input());
  const again = input({ name: "BABKA drozdzowa", tags: ["Niepotrzebny"] });
  const id = randomUUID();
  expect((await add(again, { id })).json()).toEqual({
    status: "similar",
    similar: [{ id: first.id, name: "Babka drożdżowa", ingredients: ["500 g mąki"] }],
  });
  expect((await list()).total).toBe(1);
  expect(await db.client.tag.count({ where: { name: "Niepotrzebny" } })).toBe(0);

  const anyway = await add(again, { id, allowSimilar: true });
  expect(anyway.json()).toMatchObject({ status: "saved", recipe: { id } });
  expect((await list()).total).toBe(2);
});

it("edits a recipe, keeps the ids and refuses an outdated version", async () => {
  const recipe = await added(input());
  const url = `/recipes/${recipe.id}`;
  const flour = recipe.ingredientGroups[0]!.ingredients[0]!;
  const changed = input({
    ingredientGroups: [
      {
        name: null,
        ingredients: [{ text: "drożdże" }, { ...flour, text: "600 g mąki" }],
      },
    ],
  });
  const saved = await send("PUT", url, { version: 1, recipe: changed });
  expect(saved.statusCode).toBe(200);
  expect(recipeDetailsSchema.parse(saved.json())).toMatchObject({
    version: 2,
    ingredientGroups: [
      { ingredients: [{ text: "drożdże" }, { id: flour.id, text: "600 g mąki" }] },
    ],
  });

  const tags = ["Spóźniony"];
  const late = await send("PUT", url, { version: 1, recipe: input({ tags }) });
  expect(late.statusCode).toBe(409);
  expect(errorResponseSchema.parse(late.json()).error.code).toBe("VERSION_CONFLICT");
  expect((await get(url)).json()).toEqual(saved.json());
  expect(await db.client.tag.count({ where: { name: "Spóźniony" } })).toBe(0);

  const missing = await send("PUT", `/recipes/${UNKNOWN_ID}`, {
    version: 1,
    recipe: input(),
  });
  expect(missing.statusCode).toBe(404);
});

it("saves a recipe without preparation steps", async () => {
  const response = await add(input({ steps: [] }));
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ recipe: { steps: [] } });
});

it("names what an incomplete or invalid recipe lacks and saves nothing", async () => {
  const cases: [object, string][] = [
    [{ name: "  " }, "recipe.name"],
    [
      { ingredientGroups: [{ name: "Krem", ingredients: [] }] },
      "recipe.ingredientGroups",
    ],
    [{ steps: [{ text: " " }] }, "recipe.steps.0.text"],
    [{ tips: undefined }, "recipe.tips"],
  ];
  for (const [changes, path] of cases) {
    const response = await add(input(changes));
    expect(response.statusCode).toBe(400);
    const { error } = errorResponseSchema.parse(response.json());
    expect(error.issues?.map((issue) => issue.path)).toContain(path);
  }
  expect((await add(input({ categoryIds: [UNKNOWN_ID] }))).statusCode).toBe(404);
  expect((await list()).total).toBe(0);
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
    runFixtures(command.split(" "), {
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
  await createRecipe(db.client, content({ personalNotes: "[e2e]" }), "PUBLISHED");
  const [test, real] = (await list()).recipes;
  expect(await run(`trash ${real!.id}`)).toBe(1);
  expect(await run(`trash ${test!.id}`)).toBe(0);
  expect((await list()).total).toBe(fixtureRecipes.length + 1);
  expect(await run("clean")).toBe(0);
  expect((await list()).total).toBe(fixtureRecipes.length + 1);
  expect(await run("remove")).toBe(0);
  expect((await list()).recipes.map(({ name }) => name)).toEqual(["Prawdziwy"]);
});
