import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { createRecipeEndpoint, type RecipeInput, trashEndpoint } from "@przepisy/shared";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/* Deleting and bringing back recipes, through the real pages, API and database. */

const MARK = "[e2e]";
const ORIGIN = "http://localhost:3000";

/** Letters only, because numbers in names do not count when recipes are compared. */
const word = () =>
  [...randomUUID().replaceAll("-", "")]
    .slice(0, 12)
    .map((digit) => String.fromCharCode(97 + parseInt(digit, 16)))
    .join("");

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const dialog = (page: Page) => page.getByRole("alertdialog");
const row = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Przepisy w koszu" })
    .getByRole("listitem")
    .filter({ hasText: name });

async function createRecipe(page: Page, name: string): Promise<string> {
  const recipe: RecipeInput = {
    name,
    ingredientGroups: [
      { name: "Ciasto", ingredients: [{ text: word() }, { text: word() }] },
      { name: "Krem", ingredients: [{ text: word() }] },
    ],
    steps: [{ text: "Wymieszać." }],
    tips: ["Studzić powoli."],
    personalNotes: MARK,
    categoryIds: [],
    tags: [`${MARK} ${word()}`],
    dishPhotoId: null,
    originalPhotoIds: [],
  };
  const response = await page.request.post("/api/recipes", {
    headers: { origin: ORIGIN },
    data: { id: randomUUID(), recipe, allowSimilar: true },
  });
  const saved = createRecipeEndpoint.response.parse(await response.json());
  if (saved.status !== "saved") throw new Error(saved.status);
  return saved.recipe.id;
}

const trashed = async (page: Page) =>
  trashEndpoint.response
    .parse(await (await page.request.get("/api/trash")).json())
    .recipes.map(({ name }) => name);

/** The names of the recipes that this device keeps for the time without a connection. */
const kept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const opening = indexedDB.open("cookbook-copy");
        opening.onerror = () => reject(new Error("no copy"));
        opening.onsuccess = () => {
          const all = opening.result
            .transaction("recipes")
            .objectStore("recipes")
            .getAll();
          all.onsuccess = () => {
            opening.result.close();
            resolve((all.result as { name: string }[]).map(({ name }) => name));
          };
        };
      }),
  );

async function problems(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

test("a recipe goes to the trash after a question, and comes back whole", async ({
  page,
}) => {
  const name = `Tort ${word()}`;
  const id = await createRecipe(page, name);
  await page.goto(`/?szukaj=${name}`);
  await page.locator("main").getByRole("link", { name }).click();
  await button(page, `Do ulubionych: ${name}`).click();
  await expect(button(page, `Ulubiony: ${name}`)).toBeVisible();
  await expect(page.getByRole("region", { name: "Moje notatki" })).toBeVisible();
  const before = await page.locator("article").innerText();
  await expect.poll(() => kept(page), { timeout: 20_000 }).toContain(name);

  await button(page, "Przenieś do kosza").click();
  await expect(dialog(page)).toContainText("Przenieść przepis do kosza?");
  await expect(dialog(page)).toContainText("Możesz go przywrócić przez 30 dni.");
  await expect(dialog(page).getByRole("button")).toHaveText([
    "Przenieś do kosza",
    "Anuluj",
  ]);
  await expect(dialog(page).getByRole("button", { name: "Anuluj" })).toBeFocused();
  expect(await problems(page)).toEqual([]);
  await dialog(page).getByRole("button", { name: "Anuluj" }).click();
  await expect(dialog(page)).toBeHidden();
  expect(await trashed(page)).not.toContain(name);

  await button(page, "Przenieś do kosza").click();
  await dialog(page).getByRole("button", { name: "Przenieś do kosza" }).click();
  await expect(page.getByText(`Przepis „${name}” jest w koszu.`)).toBeVisible();
  await expect(page).toHaveURL("/");
  expect(await trashed(page)).toContain(name);
  expect(await kept(page)).not.toContain(name);
  for (const address of [`/?szukaj=${name}`, "/ulubione"]) {
    await page.goto(address);
    await expect(page.locator("main").getByRole("heading").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("main").getByRole("link", { name })).toHaveCount(0);
  }
  await page.goto(`/przepisy/${id}`);
  await expect(page.getByText("Nie znaleziono tego, czego szukasz.")).toBeVisible();

  await page.goto("/wiecej");
  await page.locator("main").getByRole("link", { name: "Kosz" }).click();
  await expect(row(page, name)).toContainText("Usunięto:");
  await expect(row(page, name)).toContainText("Zostało 30 dni na przywrócenie");
  expect(await problems(page)).toEqual([]);
  await button(page, `Przywróć: ${name}`).click();
  await expect(page.getByText(`Przepis „${name}” został przywrócony.`)).toBeVisible();
  await expect(row(page, name)).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Kosz", level: 1 }).locator(".."),
  ).toBeFocused();

  await page.goto(`/przepisy/${id}`);
  await expect(button(page, `Ulubiony: ${name}`)).toBeVisible();
  await expect.poll(() => page.locator("article").innerText()).toBe(before);
  await expect.poll(() => kept(page), { timeout: 20_000 }).toContain(name);
});

test("a recipe is deleted for good only after another question", async ({ page }) => {
  const name = `Tort ${word()}`;
  const id = await createRecipe(page, name);
  await page.request.delete(`/api/recipes/${id}`, { headers: { origin: ORIGIN } });
  await page.goto("/wiecej/kosz");
  await button(page, `Usuń na zawsze: ${name}`).click();
  await expect(dialog(page)).toContainText(`Usunąć „${name}” na zawsze?`);
  await expect(dialog(page)).toContainText("Tego nie da się cofnąć.");
  await expect(
    dialog(page).getByRole("button", { name: "Zostaw w koszu" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(row(page, name)).toBeVisible();

  await button(page, `Usuń na zawsze: ${name}`).click();
  await dialog(page).getByRole("button", { name: "Usuń na zawsze" }).click();
  await expect(row(page, name)).toHaveCount(0);
  expect(await trashed(page)).not.toContain(name);
});

test("without a connection, the question stays open and says why", async ({ page }) => {
  const name = `Tort ${word()}`;
  const id = await createRecipe(page, name);
  await page.goto(`/przepisy/${id}`);
  await expect(button(page, "Przenieś do kosza")).toBeVisible();
  await page.context().setOffline(true);
  await button(page, "Przenieś do kosza").click();
  await dialog(page).getByRole("button", { name: "Przenieś do kosza" }).click();
  await expect(dialog(page).getByRole("alert")).not.toBeEmpty();
  await page.context().setOffline(false);
  expect(await trashed(page)).not.toContain(name);
});
