import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import {
  createRecipeEndpoint,
  photoSchema,
  recipeEndpoint,
  type RecipeInput,
} from "@przepisy/shared";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * Saving a copy of the cookbook and restoring it. Runs after all other tests, because it sees the
 * recipes of every one of them and the API restores one copy at a time.
 */
test.describe.configure({ mode: "serial" });

const MARK = "[e2e]";
const ORIGIN = "http://localhost:3000";
const headers = { origin: ORIGIN };

const word = () =>
  [...randomUUID().replaceAll("-", "")]
    .slice(0, 12)
    .map((digit) => String.fromCharCode(97 + parseInt(digit, 16)))
    .join("");

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const value = (page: Page, label: string) =>
  page
    .locator("dl > div")
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator("dd");

async function problems(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

async function createRecipe(page: Page, name: string) {
  // A picture that no other recipe has, drawn by the browser.
  const dataUrl = await page.evaluate((text) => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#f5deb3";
    context.fillRect(0, 0, 640, 480);
    context.fillStyle = "#333";
    context.font = "40px sans-serif";
    context.fillText(text, 40, 200);
    return canvas.toDataURL("image/png");
  }, name);
  const upload = await page.request.post("/api/photos?role=ORIGINAL", {
    headers: { ...headers, "content-type": "image/png" },
    data: Buffer.from(dataUrl.split(",")[1]!, "base64"),
  });
  const photo = photoSchema.parse(await upload.json());
  const recipe: RecipeInput = {
    name,
    ingredientGroups: [{ name: null, ingredients: [{ text: word() }, { text: word() }] }],
    steps: [{ text: "Wymieszać." }],
    tips: [],
    personalNotes: MARK,
    categoryIds: [],
    tags: [],
    dishPhotoId: null,
    originalPhotoIds: [photo.id],
  };
  const response = await page.request.post("/api/recipes", {
    headers,
    data: { id: randomUUID(), recipe, allowSimilar: true },
  });
  const saved = createRecipeEndpoint.response.parse(await response.json());
  if (saved.status !== "saved") throw new Error(saved.status);
  return saved.recipe;
}

async function pick(page: Page, name: string, buffer: Buffer) {
  await page
    .locator("[data-backup-input]")
    .setInputFiles({ name, mimeType: "application/zip", buffer });
}

test("a copy is saved, and brings back a recipe that was deleted for good", async ({
  page,
}) => {
  await page.goto("/");
  const name = `Tort ${word()}`;
  const recipe = await createRecipe(page, name);

  await page.goto("/wiecej");
  await page.locator("main").getByRole("link", { name: "Kopia zapasowa" }).click();
  await expect(value(page, "Przepisy")).toContainText(/przepis/);
  expect(await problems(page)).toEqual([]);
  const downloading = page.waitForEvent("download");
  await button(page, "Pobierz kopię wszystkich przepisów").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^przepisy-marysi-kopia-[\d-]+\.zip$/);
  const archive = await readFile(await download.path());
  await expect(page.getByText(/Pobieranie się zaczęło/)).toBeVisible();

  await page.request.delete(`/api/recipes/${recipe.id}`, { headers });
  await page.request.delete(`/api/trash/${recipe.id}`, { headers });

  await page.getByRole("link", { name: "Przywróć przepisy z kopii" }).click();
  await expect(button(page, "Wybierz plik z kopią")).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await pick(page, "kopia.zip", archive);
  await expect(button(page, "Przywróć przepisy")).toBeVisible({ timeout: 60_000 });
  await expect(value(page, "Nowe dla książki")).toHaveText("1");
  expect(await problems(page)).toEqual([]);
  await button(page, "Przywróć przepisy").click();
  await expect(value(page, "Przywrócone przepisy")).toHaveText("1", { timeout: 60_000 });
  expect(await problems(page)).toEqual([]);
  await button(page, "Zobacz przepisy").click();
  await expect(page).toHaveURL("/");
  await expect(page.locator("main").getByRole("link", { name })).toBeVisible();

  const restored = recipeEndpoint.response.parse(
    await (await page.request.get(`/api/recipes/${recipe.id}`)).json(),
  );
  expect({ ...restored, version: 0 }).toMatchObject({
    name,
    ingredientGroups: recipe.ingredientGroups,
    steps: recipe.steps,
    personalNotes: MARK,
  });
  const image = await page.request.get(`/api${restored.originalPhotos[0]!.originalUrl}`);
  expect(image.status()).toBe(200);

  // Changed since then: the copy only adds beside it, and only when the user wants that.
  const { version, id } = restored;
  const change = { ...input(restored), steps: [{ text: "Upiec." }] };
  const saved = await page.request.put(`/api/recipes/${id}`, {
    headers,
    data: { version, recipe: change },
  });
  expect(saved.status()).toBe(200);
  await page.goto("/wiecej/kopia-zapasowa/przywroc");
  await pick(page, "kopia.zip", archive);
  await expect(page.getByText("Nie ma tu nic, czego brakowałoby w książce.")).toBeVisible(
    {
      timeout: 60_000,
    },
  );
  await expect(
    page.locator("main").getByRole("listitem").filter({ hasText: name }),
  ).toBeVisible();
  await page.getByRole("radio", { name: "Dodaj je obok" }).check();
  await button(page, "Przywróć przepisy").click();
  await button(page, "Zobacz przepisy").click({ timeout: 60_000 });
  await page.goto(`/?szukaj=${name}`);
  const links = page.locator("main article").getByRole("link");
  await expect(links).toHaveCount(2);
  await expect(links.filter({ hasText: "(z kopii)" })).toHaveCount(1);
});

const input = (
  recipe: ReturnType<typeof recipeEndpoint.response.parse>,
): RecipeInput => ({
  name: recipe.name,
  ingredientGroups: recipe.ingredientGroups,
  steps: recipe.steps,
  tips: recipe.tips,
  personalNotes: recipe.personalNotes,
  categoryIds: recipe.categoryIds,
  tags: recipe.tags,
  dishPhotoId: recipe.dishPhoto?.id ?? null,
  originalPhotoIds: recipe.originalPhotos.map((photo) => photo.id),
});

test("a file that is no copy is refused, and a lost connection goes on", async ({
  page,
}) => {
  await page.goto("/wiecej/kopia-zapasowa/przywroc");
  await pick(page, "zdjecia.zip", Buffer.from("PK to nie jest archiwum"));
  await expect(page.getByText("Tego pliku nie można użyć.")).toBeVisible();
  await expect(page.getByText(/W książce nic się nie zmieniło/)).toBeVisible();
  expect(await problems(page)).toEqual([]);

  const archive = await (await page.request.get("/api/backup/file")).body();
  let failures = 4;
  await page.route("**/api/restoration/*/file*", (route) =>
    failures-- > 0 ? route.abort() : route.continue(),
  );
  await pick(page, "kopia.zip", archive);
  await expect(page.getByText("Nie udało się wczytać pliku.")).toBeVisible({
    timeout: 40_000,
  });
  await button(page, "Spróbuj ponownie").click();
  await expect(page.getByRole("heading", { name: /^Kopia z dnia/ })).toBeVisible({
    timeout: 60_000,
  });
  // Someone who leaves finds everything as it was.
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Kopia z dnia/ })).toBeVisible();
  await page.getByRole("button", { name: /^(Anuluj|Zakończ)$/ }).click();
  await expect(button(page, "Wybierz plik z kopią")).toBeVisible();
});
