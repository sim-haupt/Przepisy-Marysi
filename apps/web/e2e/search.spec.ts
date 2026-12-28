import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * The search, its suggestions and the filters, through the real pages, API and database. Most
 * tests use the example recipes. `pnpm fixtures clean` removes everything that is written here.
 */
const MARK = "[e2e]";

const field = (page: Page) => page.getByRole("combobox");
const recipe = (page: Page, name: string) =>
  page.getByRole("list", { name: "Przepisy" }).getByRole("link", { name, exact: true });
const suggestions = (page: Page) => page.getByRole("listbox", { name: "Podpowiedzi" });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const filters = (page: Page) => page.getByRole("dialog", { name: "Filtry" });

/** Like typing, one letter after the other. */
const type = (page: Page, text: string) => field(page).pressSequentially(text);

async function open(page: Page, path = "/") {
  await page.goto(path);
  await expect(page.locator("article").first()).toBeVisible();
}

async function problems(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

/** Saves a recipe through the API, as the form does. */
async function addRecipe(page: Page, name: string, tags: string[]) {
  const response = await page.request.post("/api/recipes", {
    headers: { origin: "http://localhost:3000" },
    data: {
      id: randomUUID(),
      allowSimilar: true,
      recipe: {
        name,
        ingredientGroups: [{ name: null, ingredients: [{ text: "1 szczypta testu" }] }],
        steps: [{ text: "Wymieszać." }],
        tips: [],
        personalNotes: MARK,
        categoryIds: [],
        tags,
        dishPhotoId: null,
        originalPhotoIds: [],
      },
    },
  });
  expect(response.ok()).toBe(true);
}

test("finds other forms, missing accents and misspelled words", async ({ page }) => {
  await open(page);
  for (const [search, name] of [
    ["zurek", "Żurek na domowym zakwasie"],
    ["sernk", "Sernik z rodzynkami"],
    ["golompki", "Gołąbki w sosie pomidorowym"],
    ["ryż mięso", "Gołąbki w sosie pomidorowym"],
    ["jablko cynamon", "Kompot z suszonych owoców na wigilijny stół"],
  ] as const) {
    await field(page).fill(search);
    await expect(
      page.getByRole("list", { name: "Przepisy" }).getByRole("link", { name }).first(),
    ).toBeVisible();
    await expect(recipe(page, "Mizeria")).toBeHidden();
  }
});

test("suggests recipes and ingredients while typing", async ({ page }) => {
  await open(page);
  await type(page, "jab");
  const list = suggestions(page);
  await expect(list).toBeVisible();
  await expect(
    list.getByRole("group", { name: "Składniki" }).getByRole("option", {
      name: "Jabłka",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    list.getByRole("group", { name: "Przepisy" }).getByRole("option").first(),
  ).toContainText(/jabł/i);
  expect(await problems(page)).toEqual([]);
  for (const option of await list.getByRole("option").all()) {
    expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }

  await list.getByRole("option", { name: "Jabłka", exact: true }).click();
  await expect(list).toBeHidden();
  await expect(field(page)).toHaveValue("Jabłka");
  await expect(page).toHaveURL(`/?szukaj=${encodeURIComponent("Jabłka")}`);
  await expect(recipe(page, "Szarlotka na kruchym cieście")).toBeVisible();

  const clear = button(page, "Wyczyść wyszukiwanie");
  const size = (await clear.boundingBox())!;
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(48);
  await clear.click();
  await expect(field(page)).toHaveValue("");
  await expect(field(page)).toBeFocused();
  await expect(page).toHaveURL("/");
});

test("a suggested recipe opens with the keyboard, and the way back finds the search", async ({
  page,
}) => {
  await open(page);
  await type(page, "sernk");
  await expect(suggestions(page).getByRole("option").first()).toHaveText(/^Sernik/);
  await page.keyboard.press("ArrowDown");
  const marked = suggestions(page).getByRole("option", { selected: true });
  const name = await marked.innerText();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await button(page, "Wstecz").click();
  await expect(field(page)).toHaveValue("sernk");
  await expect(recipe(page, name)).toBeVisible();
  await expect(suggestions(page)).toBeHidden();
});

test("an answer that is out of date never replaces a newer one", async ({ page }) => {
  await open(page);
  let release: () => void = () => undefined;
  const cancelled = page.waitForEvent("requestfailed", (request) =>
    request.url().includes("search=bigos"),
  );
  await page.route(/\/api\/recipes\?.*search=bigos/, async (route) => {
    await new Promise<void>((resolve) => (release = resolve));
    await route.continue().catch(() => undefined);
  });
  await field(page).fill("bigos");
  await page.waitForRequest(/search=bigos/);
  await field(page).fill("mizeria");
  await cancelled;
  release();
  await expect(recipe(page, "Mizeria")).toBeVisible();
  await expect(recipe(page, "Bigos")).toBeHidden();
});

test("filters of several kinds work together and can be removed one by one", async ({
  page,
}, { project }) => {
  const word = randomUUID().slice(0, 8);
  const [first, second] = [`${MARK} ${word} a`, `${MARK} ${word} b`];
  const names = ["Pierwszy", "Drugi", "Trzeci"].map((name) => `${name} ${word}`);
  await open(page);
  await addRecipe(page, names[0]!, [first]);
  await addRecipe(page, names[1]!, [second]);
  await addRecipe(page, names[2]!, [first, second]);
  await page.reload();
  await button(page, `Do ulubionych: ${names[0]}`).click();
  await expect(button(page, `Ulubiony: ${names[0]}`)).toBeVisible();

  await button(page, "Filtry").click();
  await filters(page).getByRole("button", { name: first }).click();
  await expect(button(page, "Pokaż 2 przepisy")).toBeVisible();
  await filters(page).getByRole("button", { name: second }).click();
  await expect(button(page, "Pokaż 3 przepisy")).toBeVisible();
  expect(await problems(page)).toEqual([]);
  // At the lower edge of a phone, and in the middle of a larger screen.
  const box = (await filters(page).boundingBox())!;
  const below = page.viewportSize()!.height - box.y - box.height;
  if (project.name === "phone") expect(below).toBeLessThan(2);
  else expect(below).toBeGreaterThan(20);

  await filters(page).getByRole("switch", { name: "Tylko ulubione" }).click();
  await button(page, "Pokaż 1 przepis").click();
  await expect(filters(page)).toBeHidden();
  await expect(page.getByText("Znaleziono: 1 przepis")).toBeVisible();
  await expect(button(page, "Filtry (3)")).toBeVisible();

  // A reload and the way back from a recipe keep the filters.
  await page.reload();
  await recipe(page, names[0]!).click();
  await expect(page.getByRole("heading", { level: 1, name: names[0] })).toBeVisible();
  await button(page, "Wstecz").click();
  await expect(button(page, "Filtry (3)")).toBeVisible();

  await button(page, "Usuń filtr Tylko ulubione").click();
  await expect(page.getByRole("group", { name: "Wybrane filtry" })).toBeFocused();
  await expect(page.getByText("Znaleziono: 3 przepisy")).toBeVisible();
  await button(page, `Usuń filtr ${second}`).click();
  await expect(recipe(page, names[1]!)).toBeHidden();
  await field(page).fill("bigos");
  // Closes the suggestions, which cover the list.
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Nie znaleziono przepisów." }),
  ).toBeVisible();
  await button(page, "Wyczyść filtry").first().click();
  await expect(recipe(page, "Bigos")).toBeVisible();
  await expect(page).toHaveURL("/?szukaj=bigos");
});

test("a suggested tag becomes a filter", async ({ page }) => {
  const word = randomUUID().slice(0, 8);
  const tag = `${MARK} ${word}`;
  await open(page);
  await addRecipe(page, `Czwarty ${randomUUID().slice(0, 8)}`, [tag]);
  await type(page, word);
  await suggestions(page)
    .getByRole("group", { name: "Tagi" })
    .getByRole("option", { name: tag })
    .click();
  await expect(button(page, `Usuń filtr ${tag}`)).toBeVisible();
  await expect(field(page)).toHaveValue("");
  await expect(page.getByText("Znaleziono: 1 przepis")).toBeVisible();
});

test("search, filters, order and place are kept on the way back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await open(page, "/?szukaj=maka");
  await button(page, /^Sortowanie/).click();
  await page.getByText("Najstarsze").click();
  await button(page, "Zamknij").click();
  const card = page.locator("article").nth(5);
  await card.scrollIntoViewIfNeeded();
  const name = await card.getByRole("link").innerText();
  const place = await page.evaluate(() => window.scrollY);
  expect(place).toBeGreaterThan(500);
  await card.getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await button(page, "Wstecz").click();
  await expect(page).toHaveURL("/?szukaj=maka");
  await expect(card.getByRole("link")).toHaveText(name);
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - place))
    .toBeLessThan(5);
  await button(page, "Sortowanie: Najstarsze").click();
  await expect(page.getByRole("radio", { name: "Najstarsze" })).toBeChecked();
});

for (const [appearance, textSize] of [
  ["light", "standard"],
  ["dark", "extra-large"],
] as const) {
  test(`${appearance}, ${textSize} text: suggestions and filters fit every width`, async ({
    page,
  }, { project }) => {
    test.skip(project.name === "phone", "This test sets the widths itself.");
    await page.addInitScript(
      ([appearance, textSize]) => {
        localStorage.setItem("appearance", appearance);
        localStorage.setItem("text-size", textSize);
      },
      [appearance, textSize] as const,
    );
    const measure = () =>
      page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        small: [...document.querySelectorAll("main button, main input, main label")]
          .map((target) => ({ target, box: target.getBoundingClientRect() }))
          .filter(({ target, box }) => {
            // The whole row of a switch is its target.
            if (target.closest("label") !== target && target.closest("label"))
              return false;
            if (target.matches("label.sr-only")) return false;
            // While something moves, a browser can answer 47.99.
            const [width, height] = [Math.round(box.width), Math.round(box.height)];
            return width > 0 && (width < 48 || height < 48);
          })
          .map(({ target }) => target.outerHTML),
      }));
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      await type(page, "ma");
      await expect(suggestions(page)).toBeVisible();
      expect(await measure(), `at ${width}px`).toEqual({ overflow: 0, small: [] });
      expect(await problems(page)).toEqual([]);
      await page.keyboard.press("Escape");
      await button(page, "Filtry").click();
      await filters(page).getByRole("button", { name: "Zupy" }).click();
      await expect(button(page, /^Pokaż \d+ przepis/)).toBeInViewport({ ratio: 1 });
      expect(await measure(), `at ${width}px`).toEqual({ overflow: 0, small: [] });
      expect(await problems(page)).toEqual([]);
    }
  });
}
