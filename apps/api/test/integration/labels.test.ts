import { createRecipe, createSetupToken, listCategories } from "@przepisy/database";
import { content, useTestDatabase } from "@przepisy/database/testing";
import {
  categoriesEndpoint,
  errorResponseSchema,
  type RecipeDetails,
  recipeDetailsSchema,
  recipesEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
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
  await db.client.tag.deleteMany();
});

type Method = "GET" | "POST" | "PUT" | "DELETE";
const send = (method: Method, url: string, payload?: object) =>
  app.inject({ method, url, cookies, headers: { origin: ORIGIN }, payload });

async function added(url: string, name: string) {
  const response = await send("POST", url, { name });
  expect(response.statusCode).toBe(200);
  return response.json<{ id: string; name: string }>();
}
const list = async (url: string) =>
  Object.values((await send("GET", url)).json<object>())[0] as {
    id: string;
    name: string;
    recipeCount?: number;
  }[];
const read = async (id: string): Promise<RecipeDetails> =>
  recipeDetailsSchema.parse((await send("GET", `/recipes/${id}`)).json());

describe.each(["/categories", "/tags"])("%s", (url) => {
  it("are created, renamed and deleted", async () => {
    const label = await added(url, "  Na   święta ");
    expect(label.name).toBe("Na święta");
    expect(await list(url)).toContainEqual(expect.objectContaining(label));

    const renamed = await send("PUT", `${url}/${label.id}`, { name: "Na Wielkanoc" });
    expect(renamed.json()).toEqual({ id: label.id, name: "Na Wielkanoc" });
    const names = (await list(url)).map(({ name }) => name);
    expect(names).toContain("Na Wielkanoc");
    expect(names).not.toContain("Na święta");

    const deleted = await send("DELETE", `${url}/${label.id}`);
    expect(deleted.json()).toEqual({ id: label.id });
    expect((await list(url)).map(({ id }) => id)).not.toContain(label.id);
    for (const method of ["DELETE", "PUT"] as const) {
      const again = await send(method, `${url}/${label.id}`, { name: "Inna" });
      expect(again.statusCode).toBe(404);
    }
  });

  it("do not repeat a name with other capitals or spaces", async () => {
    const first = await added(url, "Od babci");
    const second = await added(url, "Od cioci");
    const before = await list(url);
    for (const response of [
      await send("POST", url, { name: " OD  babci " }),
      await send("PUT", `${url}/${second.id}`, { name: "od BABCI" }),
    ]) {
      expect(response.statusCode).toBe(409);
      expect(errorResponseSchema.parse(response.json()).error.code).toBe("NAME_TAKEN");
    }
    expect(await list(url)).toEqual(before);
    // Its own name with other capitals is a normal change.
    const own = await send("PUT", `${url}/${first.id}`, { name: "OD BABCI" });
    expect(own.statusCode).toBe(200);
    for (const { id } of [first, second]) await send("DELETE", `${url}/${id}`);
  });

  it("refuse simultaneous requests for the same name, except one", async () => {
    const answers = await Promise.all(
      [1, 2, 3].map(() => send("POST", url, { name: "Naraz" })),
    );
    expect(answers.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409, 409]);
  });

  it("refuse invalid names, strangers and other sites", async () => {
    const before = await list(url);
    for (const name of ["", "   ", "x".repeat(61), undefined]) {
      expect((await send("POST", url, { name })).statusCode).toBe(400);
    }
    expect((await send("DELETE", `${url}/1`)).statusCode).toBe(400);
    for (const [method, path] of [
      ["POST", url],
      ["PUT", `${url}/${UNKNOWN_ID}`],
      ["DELETE", `${url}/${UNKNOWN_ID}`],
    ] as const) {
      const request = { method, url: path, payload: { name: "Obca" } };
      const stranger = await app.inject({ ...request, headers: { origin: ORIGIN } });
      expect(stranger.statusCode).toBe(401);
      const site = { origin: "https://evil.example" };
      const foreign = await app.inject({ ...request, cookies, headers: site });
      expect(foreign.statusCode).toBe(403);
    }
    expect(await list(url)).toEqual(before);
  });
});

it("renaming shows in recipes, and deleting takes labels off but keeps every recipe", async () => {
  const category = await added("/categories", "Próbna");
  const tag = await added("/tags", "Próbny");
  const [kept] = await listCategories(db.client);
  const ids: string[] = [];
  for (const name of ["Bigos", "Sernik", "Rosół"]) {
    const { id } = await createRecipe(
      db.client,
      content({ name, categoryIds: [category.id, kept!.id], tagIds: [tag.id] }),
      "PUBLISHED",
    );
    ids.push(id);
  }
  await send("PUT", `/recipes/${ids[0]}/favourite`, { isFavourite: true });
  const count = async (id: string) =>
    categoriesEndpoint.response
      .parse((await send("GET", "/categories")).json())
      .categories.find((item) => item.id === id)?.recipeCount;
  expect(await count(category.id)).toBe(3);

  await send("PUT", `/categories/${category.id}`, { name: "Zmieniona" });
  await send("PUT", `/tags/${tag.id}`, { name: "Zmieniony" });
  const before = await Promise.all(ids.map(read));
  for (const recipe of before) {
    expect(recipe).toMatchObject({
      categories: [kept!.name, "Zmieniona"],
      tags: ["Zmieniony"],
    });
  }

  expect((await send("DELETE", `/categories/${category.id}`)).statusCode).toBe(200);
  expect((await send("DELETE", `/tags/${tag.id}`)).statusCode).toBe(200);

  const all = recipesEndpoint.response.parse((await send("GET", "/recipes")).json());
  expect(all.total).toBe(3);
  const after = await Promise.all(ids.map(read));
  expect(after).toEqual(
    before.map((recipe) => ({
      ...recipe,
      version: recipe.version + 2,
      categories: [kept!.name],
      categoryIds: [kept!.id],
      tags: [],
    })),
  );
  expect(after[0]!.isFavourite).toBe(true);
  expect(await count(category.id)).toBeUndefined();
  expect(await count(kept!.id)).toBe(3);
});
