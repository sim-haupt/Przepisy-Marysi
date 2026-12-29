import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * Categories, tags and favourites, through the real pages, API and database. The mark at the
 * start of names and notes lets `pnpm fixtures clean` remove everything afterwards.
 */
const MARK = "[e2e]";

/** Letters only, because numbers in names do not count when recipes are compared. */
const word = () =>
  [...randomUUID().replaceAll("-", "")]
    .slice(0, 12)
    .map((digit) => String.fromCharCode(97 + parseInt(digit, 16)))
    .join("");
const label = () => `${MARK} ${word()}`;

const title = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const row = (page: Page, name: string) =>
  page.locator("main").getByRole("listitem").filter({ hasText: name });
const dialogButton = (page: Page, name: string) =>
  page.locator("dialog[open]").getByRole("button", { name, exact: true });

async function openSection(page: Page, name: RegExp) {
  const section = page.getByRole("button", { name });
  if ((await section.getAttribute("aria-expanded")) === "false") await section.click();
}

/** Fills in a new recipe up to its categories and tags, without saving. */
async function startRecipe(page: Page, name: string) {
  await page.goto("/dodaj/recznie");
  await page.getByRole("textbox", { name: "Nazwa przepisu" }).fill(name);
  await page.getByRole("textbox", { name: "Składnik 1", exact: true }).fill(word());
  await page.getByRole("textbox", { name: "Krok 1", exact: true }).fill("Wymieszać.");
  await openSection(page, /^Moje notatki/);
  await page.getByRole("textbox", { name: "Moje notatki" }).fill(MARK);
  await openSection(page, /^Kategorie/);
  await openSection(page, /^Tagi/);
}

async function saveRecipe(page: Page, name: string) {
  await button(page, /^Zapisz( przepis)?$/).click();
  await expect(title(page, name)).toBeVisible();
  await expect(page.getByRole("region", { name: "Składniki" })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** Without a reload, so that what is already loaded has to be right. */
async function openFromMore(page: Page, name: string) {
  await page.getByRole("navigation").getByRole("link", { name: "Więcej" }).click();
  await page.locator("main").getByRole("link", { name }).click();
  await expect(title(page, name)).toBeVisible();
}

async function changeName(page: Page, from: string, to: string) {
  await button(page, `Zmień: ${from}`).click();
  const field = page.locator("dialog[open]").getByRole("textbox");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(from);
  await field.fill(to);
  await dialogButton(page, "Zapisz nazwę").click();
}

async function problems(page: Page) {
  // A dialog that is still fading in has too little contrast for a moment.
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

test("a category is created in the form, renamed and deleted, and its recipe stays", async ({
  page,
}) => {
  const name = `Tort ${word()}`;
  const category = label();
  await startRecipe(page, name);
  await button(page, "Zupy").click();
  await button(page, "Ciasta").click();
  await button(page, "Zupy").click();

  await button(page, "Nowa kategoria").click();
  const field = page.getByRole("textbox", { name: "Nazwa kategorii" });
  await expect(field).toBeFocused();
  await dialogButton(page, "Dodaj kategorię").click();
  await expect(field).toHaveAccessibleDescription(/Wpisz nazwę kategorii\.$/);
  await field.fill(`  ${category} `);
  expect(await problems(page)).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(button(page, category)).toHaveAttribute("aria-pressed", "true");
  // Nothing that was typed before is lost.
  await expect(page.getByRole("textbox", { name: "Nazwa przepisu" })).toHaveValue(name);
  await expect(page.getByRole("textbox", { name: "Krok 1" })).toHaveValue("Wymieszać.");

  // The same name with other capitals chooses the category that exists.
  await button(page, category).click();
  await expect(button(page, category)).toHaveAttribute("aria-pressed", "false");
  await button(page, "Nowa kategoria").click();
  await field.fill(category.toUpperCase());
  await dialogButton(page, "Dodaj kategorię").click();
  await expect(button(page, category)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(`Masz już kategorię „${category}”`)).toBeVisible();

  const path = await saveRecipe(page, name);
  await expect(
    page.getByRole("list", { name: "Kategorie" }).getByRole("listitem"),
  ).toHaveText(["🍰Ciasta", `🍴${category}`]);

  await openFromMore(page, "Kategorie");
  await expect(row(page, category)).toContainText("1 przepis");
  await row(page, category).getByRole("link").click();
  await expect(button(page, category)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Znaleziono: 1 przepis")).toBeVisible();
  await expect(page.getByRole("link", { name, exact: true })).toBeVisible();

  // The new name is on pages that were loaded before.
  await openFromMore(page, "Kategorie");
  const renamed = `${category} nowa`;
  await changeName(page, category, renamed);
  await expect(page.getByText("Nazwa kategorii została zmieniona.")).toBeVisible();
  await expect(button(page, `Zmień: ${renamed}`)).toBeFocused();
  await page.getByRole("navigation").getByRole("link", { name: "Przepisy" }).click();
  await expect(page.locator("article").filter({ hasText: name })).toContainText(renamed);

  await openFromMore(page, "Kategorie");
  await button(page, `Usuń: ${renamed}`).click();
  const question = page.getByRole("alertdialog", {
    name: `Usunąć kategorię „${renamed}”?`,
  });
  await expect(question).toContainText(
    "Przepisy pozostaną w Twojej książce kucharskiej.",
  );
  await expect(dialogButton(page, "Zostaw kategorię")).toBeFocused();
  expect(await problems(page)).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(question).toBeHidden();
  await expect(row(page, renamed)).toBeVisible();
  await button(page, `Usuń: ${renamed}`).click();
  await dialogButton(page, "Usuń kategorię").click();
  await expect(row(page, renamed)).toBeHidden();
  await expect(title(page, "Kategorie").locator("..")).toBeFocused();

  await page.getByRole("navigation").getByRole("link", { name: "Przepisy" }).click();
  const card = page.locator("article").filter({ hasText: name });
  await expect(card).toContainText("Ciasta");
  await expect(card).not.toContainText(renamed);
  await page.goto(path);
  await expect(title(page, name)).toBeVisible();
  await expect(page.getByText("Wymieszać.")).toBeVisible();
  await expect(page.getByText("Ciasta", { exact: true })).toBeVisible();
});

test("an address with a deleted category shows the collection", async ({ page }) => {
  await page.goto("/?kategoria=0198f1f4-0000-7000-8000-000000000001");
  await expect(page.locator("article").first()).toBeVisible();
  await expect(button(page, "Filtry")).toBeVisible();
});

test("tags are suggested, chosen, removed, renamed and deleted", async ({ page }) => {
  const [first, second] = [`Pierniki ${word()}`, `Makowiec ${word()}`];
  const holiday = `${label()} Święta`;
  const grandma = label();
  const chosen = page.getByRole("list", { name: "Tagi przepisu" });
  const suggested = page.getByRole("list", { name: "Podpowiedzi tagów" });
  const field = page.getByRole("textbox", { name: "Nowy tag" });

  await startRecipe(page, first);
  await expect(page.getByText("Ten przepis nie ma jeszcze tagów.")).toBeVisible();
  await field.fill(`  ${holiday} `);
  await button(page, "Dodaj tag").click();
  await field.fill(grandma);
  await page.keyboard.press("Enter");
  await field.fill(holiday.toUpperCase());
  await page.keyboard.press("Enter");
  await expect(chosen.getByRole("listitem")).toHaveText([holiday, grandma]);
  await expect(field).toHaveValue("");
  const path = await saveRecipe(page, first);
  await expect(
    page.getByRole("list", { name: "Tagi" }).getByRole("listitem"),
  ).toHaveCount(2);

  // A second recipe finds the tag without capitals and accents.
  await startRecipe(page, second);
  await field.fill(holiday.toLowerCase().replace("święta", "swie"));
  await expect(suggested.getByRole("listitem")).toHaveText([holiday]);
  expect(await problems(page)).toEqual([]);
  await suggested.getByRole("button", { name: holiday }).click();
  await expect(chosen.getByRole("listitem")).toHaveText([holiday]);
  await expect(field).toHaveValue("");
  await field.fill(grandma);
  await page.keyboard.press("Enter");
  await button(page, `Usuń tag ${grandma}`).click();
  await expect(chosen.getByRole("listitem")).toHaveText([holiday]);
  await expect(page.getByRole("group", { name: "Wybrane tagi" })).toBeFocused();
  await saveRecipe(page, second);

  await openFromMore(page, "Tagi");
  await changeName(page, grandma, holiday.toUpperCase());
  const input = page.locator("dialog[open]").getByRole("textbox");
  await expect(input).toHaveAccessibleDescription(
    `Masz już tag „${holiday}”. Wpisz inną nazwę.`,
  );
  const renamed = `${holiday} razem`;
  await dialogButton(page, "Anuluj").click();
  await changeName(page, holiday, renamed);
  await expect(row(page, renamed)).toBeVisible();
  await button(page, `Usuń: ${grandma}`).click();
  await expect(
    page.getByRole("alertdialog", { name: `Usunąć tag „${grandma}”?` }),
  ).toBeVisible();
  await dialogButton(page, "Usuń tag").click();
  await expect(row(page, grandma)).toBeHidden();

  await page.goto(path);
  await expect(title(page, first)).toBeVisible();
  await expect(page.getByRole("list", { name: "Tagi" })).toHaveText(renamed);
  await expect(page.getByText("Wymieszać.")).toBeVisible();
});

test("an unfinished correction follows changed tags and asks nothing", async ({
  page,
}) => {
  const name = `Keks ${word()}`;
  const [kept, deleted] = [label(), label()];
  await startRecipe(page, name);
  for (const tag of [kept, deleted]) {
    await page.getByRole("textbox", { name: "Nowy tag" }).fill(tag);
    await page.keyboard.press("Enter");
  }
  const path = await saveRecipe(page, name);
  await page.getByRole("link", { name: "Edytuj" }).click();
  await page.getByRole("textbox", { name: "Krok 1", exact: true }).fill("Upiec.");
  // The form of a saved recipe has no navigation.
  await button(page, "Wstecz").click();

  await openFromMore(page, "Tagi");
  await changeName(page, kept, `${kept} nowy`);
  await expect(row(page, `${kept} nowy`)).toBeVisible();
  await button(page, `Usuń: ${deleted}`).click();
  await dialogButton(page, "Usuń tag").click();
  await expect(row(page, deleted)).toBeHidden();

  await page.goto(path);
  await page.getByRole("link", { name: "Wróć do przepisu" }).click();
  await saveRecipe(page, name);
  await expect(page.getByText("Upiec.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Tagi" })).toHaveText(`${kept} nowy`);
  await openFromMore(page, "Tagi");
  await expect(row(page, `${kept} nowy`)).toBeVisible();
  await expect(row(page, deleted)).toBeHidden();
});

test("a lost connection is explained in the dialogs, and trying again works", async ({
  page,
}) => {
  const category = label();
  await page.goto("/wiecej/kategorie");
  await button(page, "Nowa kategoria").click();
  const field = page.getByRole("textbox", { name: "Nazwa kategorii" });
  await field.fill(category);
  const offline = (url: string) =>
    page.route(url, (route) =>
      route.request().method() === "GET" ? route.fallback() : route.abort(),
    );
  await offline("**/api/categories");
  await dialogButton(page, "Dodaj kategorię").click();
  await expect(field).toHaveAccessibleDescription(/Brak połączenia\./);
  await expect(field).toHaveValue(category);
  await page.unroute("**/api/categories");
  await dialogButton(page, "Dodaj kategorię").click();
  await expect(row(page, category)).toContainText("Brak przepisów");
  // The new row is on the screen, and the notification does not cover it.
  const place = async () => {
    const added = (await row(page, category).boundingBox())!;
    const notice = (await button(page, "Zamknij").boundingBox())!;
    return added.y > 0 && added.y + added.height <= notice.y;
  };
  await expect.poll(place).toBe(true);

  await offline("**/api/categories/*");
  await button(page, `Usuń: ${category}`).click();
  await dialogButton(page, "Usuń kategorię").click();
  await expect(page.getByRole("alertdialog").getByRole("alert")).toContainText(
    "Brak połączenia.",
  );
  await expect(row(page, category)).toBeAttached();
  await page.unroute("**/api/categories/*");
  await dialogButton(page, "Usuń kategorię").click();
  await expect(row(page, category)).toBeHidden();
});

test("a heart on the recipe page is kept, and turns back when saving fails", async ({
  page,
}) => {
  const name = `Faworki ${word()}`;
  await startRecipe(page, name);
  await saveRecipe(page, name);
  const heart = (state: string) => button(page, `${state}: ${name}`);

  await page.route("**/favourite", (route) => route.abort());
  await heart("Do ulubionych").click();
  await expect(page.locator("article").getByRole("alert")).toContainText(
    "Brak połączenia.",
  );
  await expect(heart("Do ulubionych")).toBeVisible();
  await page.unroute("**/favourite");

  const saved = page.waitForResponse("**/favourite");
  await heart("Do ulubionych").click();
  await expect(heart("Ulubiony")).toBeVisible();
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(heart("Ulubiony")).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "Ulubione" }).click();
  await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
});

test("without favourites, the page explains the heart", async ({ page }) => {
  await page.route("**/api/recipes?*", (route) =>
    route.fulfill({ json: { recipes: [], total: 0 } }),
  );
  await page.goto("/ulubione");
  await expect(
    page.getByRole("heading", { name: "Nie masz jeszcze ulubionych przepisów." }),
  ).toBeVisible();
  await expect(
    page.getByText("Dotknij serduszka przy przepisie, aby dodać go do ulubionych."),
  ).toBeVisible();
  expect(await problems(page)).toEqual([]);
});

for (const [appearance, textSize] of [
  ["light", "standard"],
  ["dark", "extra-large"],
] as const) {
  test(`${appearance}, ${textSize} text: categories and tags fit every width`, async ({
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
    // Long words, many recipes, and no tags of a developer.
    await page.route("**/api/tags", (route) =>
      route.fulfill({
        json: {
          tags: ["Konstantynopolitańczykiewiczówna", "Na święta Bożego Narodzenia"].map(
            (name, index) => ({
              id: `0198f1f4-0000-7000-8000-00000000000${index}`,
              name,
            }),
          ),
        },
      }),
    );
    for (const name of ["Kategorie", "Tagi"]) {
      await page.goto(`/wiecej/${name.toLowerCase()}`);
      await expect(page.getByRole("list", { name })).toBeVisible();
      for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const found = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          small: [...document.querySelectorAll("main button, main a")]
            .filter((target) => {
              const { width, height } = target.getBoundingClientRect();
              return width > 0 && (width < 48 || height < 48);
            })
            .map((target) => target.outerHTML),
        }));
        expect(found, `${name} at ${width}px`).toEqual({ overflow: 0, small: [] });
      }
      expect(await problems(page), name).toEqual([]);
    }
  });
}

test("many categories on the photograph never cover the heart", async ({ page }) => {
  const name = `Rogaliki ${word()}`;
  await startRecipe(page, name);
  // Only categories that exist: new ones would change the pages of tests that run beside this one.
  for (const category of [
    "Dania główne",
    "Dania jednogarnkowe",
    "Dania wegetariańskie",
    "Naleśniki i placki",
    "Sałatki i surówki",
  ]) {
    await button(page, category).click();
  }
  await saveRecipe(page, name);
  await page.evaluate(() => {
    document.documentElement.dataset.textSize = "extra-large";
  });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const heart = (await button(page, `Do ulubionych: ${name}`).boundingBox())!;
    const pills = (await page.getByRole("list", { name: "Kategorie" }).boundingBox())!;
    const heading = (await title(page, name).boundingBox())!;
    expect(pills.y, `${width}`).toBeGreaterThanOrEqual(heart.y + heart.height);
    expect(heading.y, `${width}`).toBeGreaterThan(pills.y + pills.height);
    expect(pills.x + pills.width, `${width}`).toBeLessThanOrEqual(width);
  }
});
