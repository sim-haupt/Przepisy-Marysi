import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { capitalizeName, categoryNameSchema, normalizeName } from "@przepisy/shared";
import { expect, it } from "vitest";
import { deleteCategory, listCategories, renameCategory } from "../../src";
import { useTestDatabase } from "./fixtures";

const db = useTestDatabase();

function prisma(...args: string[]) {
  return execFileSync("pnpm", ["exec", "prisma", ...args], {
    cwd: fileURLToPath(new URL("../..", import.meta.url)),
    env: { ...process.env, DATABASE_URL: db.url },
    encoding: "utf8",
    stdio: "pipe",
  });
}

const PREDEFINED = [
  "Śniadania",
  "Zupy",
  "Dania główne",
  "Dania mięsne",
  "Dania rybne",
  "Dania wegetariańskie",
  "Dania jednogarnkowe",
  "Sałatki i surówki",
  "Przekąski",
  "Dodatki",
  "Sosy i dipy",
  "Makarony",
  "Pierogi i kluski",
  "Naleśniki i placki",
  "Ciasta",
  "Ciasteczka",
  "Desery",
  "Pieczywo",
  "Przetwory",
  "Napoje",
  "Kolacje",
  "Inne",
];

it("produces exactly the tables that the Prisma schema describes", () => {
  // Exits with an error when a migration is missing.
  prisma(
    "migrate",
    "diff",
    "--from-config-datasource",
    "--to-schema",
    "prisma/schema.prisma",
    "--exit-code",
  );
});

it("seeds the predefined categories in order", async () => {
  const categories = await listCategories(db.client);
  expect(categories.map((category) => category.name)).toEqual(PREDEFINED);
  for (const { name, normalizedName } of categories) {
    expect(categoryNameSchema.parse(name)).toBe(name);
    // The migration spells these out, so they must match what the application computes.
    expect(normalizedName).toBe(normalizeName(name));
  }
});

it("does not bring back deleted or renamed categories on the next deployment", async () => {
  const before = await listCategories(db.client);
  const [breakfasts, soups] = before;
  await deleteCategory(db.client, breakfasts!.id);
  await renameCategory(db.client, soups!.id, "Zupy babci");

  prisma("migrate", "deploy");

  const names = (await listCategories(db.client)).map((category) => category.name);
  expect(names).toEqual(["Zupy babci", ...PREDEFINED.slice(2)]);
});

it("keeps recipes when a deployment runs again", async () => {
  const { id } = await db.client.recipe.create({ data: { name: "Test" } });
  prisma("migrate", "deploy");
  expect(await db.client.recipe.count({ where: { id } })).toBe(1);
});

it("gives the names of saved recipes a capital letter", async () => {
  const names = [
    "żurek babci",
    "„babciny” placek",
    "Tort Orzechowy",
    "3-minutowy omlet",
    "[?] z jabłkami",
    null,
  ];
  const ids: string[] = [];
  for (const name of names) {
    ids.push((await db.client.recipe.create({ data: { name } })).id);
  }

  const file =
    "../../prisma/migrations/20261229220000_capitalize_recipe_names/migration.sql";
  await db.client.$executeRawUnsafe(
    readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8"),
  );

  const saved = await Promise.all(
    ids.map((id) => db.client.recipe.findUniqueOrThrow({ where: { id } })),
  );
  expect(saved.map(({ name }) => name)).toEqual(
    names.map((name) => name && capitalizeName(name)),
  );
  // Devices load a recipe again when its version differs.
  expect(saved.map(({ version }) => version)).toEqual([2, 2, 1, 1, 1, 1]);
});
