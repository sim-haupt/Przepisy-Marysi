import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * Everything here goes through the real form, API and database. The mark at the start of the
 * notes and tags lets `pnpm fixtures clean` remove the recipes afterwards.
 */
const MARK = "[e2e]";

/** Letters only, because numbers in names do not count when recipes are compared. */
const unique = () => randomUUID().replace(/[^a-f]/g, "") + Date.now().toString(36);
const word = () =>
  [...unique()].map((c) => String.fromCharCode(97 + (c.charCodeAt(0) % 26))).join("");

const saveButton = (page: Page) =>
  page.getByRole("button", { name: /^Zapisz( przepis)?$/ });
const toast = (page: Page) => page.getByText("Przepis został zapisany.");
const ingredient = (page: Page, number: number) =>
  page.getByRole("textbox", { name: `Składnik ${number}`, exact: true });
const step = (page: Page, number: number) =>
  page.getByRole("textbox", { name: `Krok ${number}`, exact: true });
const section = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });
const title = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });
const question = (page: Page) =>
  page.getByText("Masz niedokończony przepis. Chcesz do niego wrócić?");

async function paste(page: Page, field: Locator, text: string) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await field.focus();
  await page.evaluate((text) => navigator.clipboard.writeText(text), text);
  await page.keyboard.press("ControlOrMeta+V");
}

async function writeNotes(page: Page, notes = "") {
  const open = page.getByRole("button", { name: /^Moje notatki/ });
  if ((await open.getAttribute("aria-expanded")) === "false") await open.click();
  await page.getByRole("textbox", { name: "Moje notatki" }).fill(`${MARK}${notes}`);
}

/** Fills in what is required, without saving. */
async function fillRecipe(page: Page, name: string, ingredients = ["mąka", "jajka"]) {
  await page.getByRole("textbox", { name: "Nazwa przepisu" }).fill(name);
  for (const [index, text] of ingredients.entries()) {
    if (index > 0) await page.keyboard.press("Enter");
    await ingredient(page, index + 1).fill(text);
  }
  await step(page, 1).fill("Wymieszać.");
  await writeNotes(page);
}

/** Saves a new recipe through the form and returns its address. */
async function addRecipe(page: Page, name: string, ingredients?: string[]) {
  await page.goto("/dodaj/recznie");
  await fillRecipe(page, name, ingredients);
  await saveButton(page).click();
  await expect(title(page, name)).toBeVisible();
  await expect(toast(page)).toBeVisible();
  return new URL(page.url()).pathname;
}

async function problems(page: Page) {
  // While the navigation changes, its colours are not the final ones.
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

test("offers four ways to add a recipe", async ({ page }) => {
  await page.goto("/dodaj");
  const ways = page.locator("main").getByRole("listitem");
  await expect(ways).toHaveText([
    "Zrób zdjęcieZrób zdjęcie przepisu z zeszytu lub książki.",
    "Wybierz zdjęciaWybierz jedno lub kilka zdjęć z telefonu.",
    "Wklej tekstWklej skopiowany przepis.",
    "Wpisz ręcznieDodaj przepis samodzielnie.",
  ]);
  expect(await problems(page)).toEqual([]);
  await ways.getByRole("link", { name: "Wklej tekst" }).click();
  await expect(title(page, "Wklej tekst")).toBeVisible();
  await page.getByRole("button", { name: "Wstecz" }).click();
  await ways.getByRole("link", { name: "Wpisz ręcznie" }).click();
  await expect(title(page, "Nowy przepis")).toBeVisible();
});

test("a recipe is written, saved once and still there after a reload", async ({
  page,
}) => {
  const name = `Tort ${word()}`;
  // Without words of its own, the recipe would resemble that of an earlier run.
  const [spice, cheese, fruit] = [word(), word(), word()];
  const tag = `${MARK} ${word().slice(0, 12)}`;
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") requests.push(request.url());
  });

  await page.goto("/dodaj/recznie");
  // The first letter becomes a capital one when the user goes on.
  const nameField = page.getByRole("textbox", { name: "Nazwa przepisu" });
  await nameField.fill(name.toLowerCase());
  await ingredient(page, 1).focus();
  await expect(nameField).toHaveValue(name);

  // Enter starts the next ingredient, and a pasted list becomes one ingredient per line.
  await ingredient(page, 1).fill(`300 g mąki ${spice}`);
  await page.keyboard.press("Enter");
  await expect(ingredient(page, 2)).toBeFocused();
  await paste(
    page,
    ingredient(page, 2),
    `- 2–3 jabłka\n- cukier ${fruit}\n- niepotrzebne`,
  );
  await expect(ingredient(page, 4)).toHaveValue("niepotrzebne");
  await expect(ingredient(page, 4)).toBeFocused();
  await page.getByRole("button", { name: "Usuń składnik: niepotrzebne" }).click();
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(ingredient(page, 4)).toHaveValue("niepotrzebne");
  await page.getByRole("button", { name: "Usuń składnik: niepotrzebne" }).click();
  await expect(ingredient(page, 4)).toBeHidden();

  await page.getByRole("button", { name: "Dodaj grupę składników" }).click();
  const groupName = page.getByRole("textbox", { name: "Nazwa grupy" });
  await expect(groupName).toBeFocused();
  await groupName.fill("Krem");
  await ingredient(page, 4).fill(`pół szklanki ${cheese}`);
  await page.getByRole("button", { name: "Dodaj składnik" }).last().click();
  await expect(ingredient(page, 5)).toBeFocused();
  await ingredient(page, 5).fill("masło");

  // Buttons move an ingredient, also into the other group, and keep the focus.
  await page.getByRole("button", { name: "Zmień kolejność składników" }).click();
  const up = page.getByRole("button", { name: "Przenieś wyżej: masło" });
  await up.focus();
  await page.keyboard.press("Enter");
  await expect(ingredient(page, 4)).toHaveValue("masło");
  await expect(up).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(ingredient(page, 3)).toHaveValue("masło");
  await expect(up).toBeFocused();
  await page.getByRole("button", { name: `Przenieś niżej: 300 g mąki ${spice}` }).click();
  await expect(ingredient(page, 1)).toHaveValue("2–3 jabłka");
  await page.getByRole("button", { name: "Gotowe: kolejność składników" }).click();
  await expect(up).toBeHidden();

  await paste(page, step(page, 1), "1. Ubić krem.\n2. Piec 45 minut.\n3. Wystudzić.");
  await expect(step(page, 3)).toHaveValue("Wystudzić.");
  await page.getByRole("button", { name: "Zmień kolejność kroków" }).click();
  await page.getByRole("button", { name: "Przenieś niżej: Ubić krem." }).click();
  await expect(step(page, 2)).toHaveValue("Ubić krem.");
  await page.getByRole("button", { name: "Dodaj krok" }).click();
  await expect(step(page, 4)).toBeFocused();
  await step(page, 4).fill("Przełożyć kremem.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Podać na zimno.");

  await page.getByRole("button", { name: /^Wskazówki/ }).click();
  await page
    .getByRole("textbox", { name: "Wskazówki" })
    .fill("Masło musi być zimne.\n\nMleko ciepłe.");
  await writeNotes(page, " Od cioci Heleny.");
  await page.getByRole("button", { name: /^Kategorie/ }).click();
  await page.getByRole("button", { name: "Ciasta", exact: true }).click();
  await page.getByRole("button", { name: /^Tagi/ }).click();
  // Never added with its button, but the user means it.
  await page.getByRole("textbox", { name: "Nowy tag" }).fill(tag);
  expect(await problems(page)).toEqual([]);

  await saveButton(page).dblclick();
  await expect(toast(page)).toBeVisible();
  await expect(title(page, name)).toBeVisible();
  expect(requests).toHaveLength(1);

  async function expectRecipe() {
    await expect(title(page, name)).toBeVisible();
    const ingredients = section(page, "Składniki");
    await expect(ingredients.getByRole("listitem")).toHaveText([
      "2–3 jabłka",
      `300 g mąki ${spice}`,
      "masło",
      `cukier ${fruit}`,
      `pół szklanki ${cheese}`,
    ]);
    await expect(ingredients.getByRole("heading", { name: "Krem" })).toBeVisible();
    await expect(section(page, "Sposób przygotowania").getByRole("listitem")).toHaveText([
      "01Piec 45 minut.Uruchom minutnik — 45 min",
      "02Ubić krem.",
      "03Wystudzić.",
      /^04Przełożyć kremem\.\s+Podać na zimno\.$/,
    ]);
    await expect(section(page, "Wskazówki").locator("p")).toHaveText([
      "Masło musi być zimne.",
      "Mleko ciepłe.",
    ]);
    await expect(section(page, "Moje notatki")).toContainText("Od cioci Heleny.");
    await expect(page.getByText("Ciasta", { exact: true })).toBeVisible();
    await expect(page.getByRole("list", { name: "Tagi" })).toHaveText(tag);
    // Nothing to see until there are photographs.
    await expect(section(page, "Oryginalny przepis")).toBeHidden();
  }
  await expectRecipe();
  await page.reload();
  await expectRecipe();
  expect(await problems(page)).toEqual([]);

  await page.goto("/");
  await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  await page.goto("/dodaj");
  await expect(question(page)).toBeHidden();
});

test("a recipe is corrected and keeps the identity of its lines", async ({ page }) => {
  const name = `Placek ${word()}`;
  const path = await addRecipe(page, name);
  const read = async () =>
    (
      await page.request.get(`/api${path.replace("przepisy", "recipes")}`)
    ).json() as Promise<{
      ingredientGroups: { ingredients: { id: string; text: string }[] }[];
    }>;
  const [flour, eggs] = (await read()).ingredientGroups[0]!.ingredients;

  await page.getByRole("link", { name: "Edytuj" }).click();
  await expect(title(page, "Popraw przepis")).toBeVisible();
  await expect(ingredient(page, 2)).toHaveValue("jajka");
  await ingredient(page, 1).fill("mąka krupczatka");
  await page.getByRole("button", { name: "Zmień kolejność składników" }).click();
  await page.getByRole("button", { name: "Przenieś wyżej: jajka" }).click();
  await page.getByRole("textbox", { name: "Nazwa przepisu" }).fill(`${name} nowy`);
  await saveButton(page).click();

  await expect(toast(page)).toBeVisible();
  await expect(title(page, `${name} nowy`)).toBeVisible();
  await page.reload();
  await expect(section(page, "Składniki").getByRole("listitem")).toHaveText([
    "jajka",
    "mąka krupczatka",
  ]);
  expect((await read()).ingredientGroups[0]!.ingredients).toEqual([
    eggs,
    { id: flour!.id, text: "mąka krupczatka" },
  ]);
});

test("editing has only save and cancel, and cancelling loses nothing by accident", async ({
  page,
}) => {
  const name = `Sałatka ${word()}`;
  const path = await addRecipe(page, name);
  const navigation = page.getByRole("navigation", { name: "Główna nawigacja" });
  const bar = page.locator("[data-action-bar]").getByRole("button");
  const cancel = page.getByRole("button", { name: "Anuluj", exact: true });
  await expect(navigation).toBeVisible();
  await page.getByRole("link", { name: "Edytuj" }).click();
  await expect(bar).toHaveText(["Zapisz", "Anuluj"]);
  await expect(navigation).toBeHidden();
  expect(await problems(page)).toEqual([]);

  // Nothing was changed, so nothing is asked.
  await cancel.click();
  await expect(page).toHaveURL(path);
  await expect(title(page, name)).toBeVisible();
  await expect(navigation).toBeVisible();

  await page.getByRole("link", { name: "Edytuj" }).click();
  await ingredient(page, 1).fill("coś innego");
  await cancel.click();
  const dialog = page.getByRole("alertdialog", { name: "Odrzucić zmiany?" });
  await expect(dialog.getByRole("button", { name: "Wróć do przepisu" })).toBeFocused();
  expect(await problems(page)).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(ingredient(page, 1)).toHaveValue("coś innego");

  await cancel.click();
  await dialog.getByRole("button", { name: "Odrzuć zmiany" }).click();
  await expect(page).toHaveURL(path);
  await expect(section(page, "Składniki")).not.toContainText("coś innego");
  // No unfinished correction is left behind.
  await expect(question(page)).toBeHidden();
  await page.getByRole("link", { name: "Edytuj" }).click();
  await expect(ingredient(page, 1)).not.toHaveValue("coś innego");
});

test("the bar stays above the navigation when the safe area of a phone changes", async ({
  page,
}) => {
  await page.goto("/dodaj/recznie");
  const navigation = page.getByRole("navigation", { name: "Główna nawigacja" });
  const bar = page.locator("[data-action-bar]");
  await expect(bar).toBeVisible();
  // As in Safari on an iPhone, whose own bar gets smaller while the page scrolls.
  await navigation.evaluate((navigation) => {
    navigation.closest<HTMLElement>(".sticky")!.style.paddingBottom = "60px";
  });
  await expect
    .poll(async () => {
      const [upper, lower] = [await bar.boundingBox(), await navigation.boundingBox()];
      return upper!.y + upper!.height <= lower!.y;
    })
    .toBe(true);
});

test("after a correction, the way back does not lead to the same recipe", async ({
  page,
}) => {
  const name = `Kluski ${word()}`;
  await addRecipe(page, name);
  await page.goto("/");
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByRole("link", { name: "Edytuj" }).click();
  await step(page, 1).fill("Zagnieść.");
  await saveButton(page).click();
  // The text alone is also in the form, which is still there for a moment.
  await expect(title(page, name)).toBeVisible();
  await page.getByRole("button", { name: "Wstecz" }).click();
  await expect(page).toHaveURL("/");
});

test("says what is missing and goes there", async ({ page }) => {
  await page.goto("/dodaj/recznie");
  await saveButton(page).click();
  const name = page.getByRole("textbox", { name: "Nazwa przepisu" });
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription("Wpisz nazwę przepisu.");
  await expect(ingredient(page, 1)).toHaveAccessibleDescription(
    "Wpisz co najmniej jeden składnik.",
  );
  expect(await problems(page)).toEqual([]);

  await name.fill("Zupa");
  await saveButton(page).click();
  await expect(ingredient(page, 1)).toBeFocused();
  // The focused field is not hidden behind the bars at the bottom.
  const field = (await ingredient(page, 1).boundingBox())!;
  const bar = (await saveButton(page).boundingBox())!;
  expect(field.y + field.height).toBeLessThanOrEqual(bar.y);
});

test("a recipe needs no preparation steps", async ({ page }) => {
  const name = `Kompot ${word()}`;
  await page.goto("/dodaj/recznie");
  await fillRecipe(page, name, ["jabłka", "woda"]);
  await step(page, 1).fill("");
  await saveButton(page).click();
  await expect(title(page, name)).toBeVisible();
  await expect(section(page, "Składniki").getByText("jabłka")).toBeVisible();
  await expect(section(page, "Sposób przygotowania")).toHaveCount(0);
  expect(await problems(page)).toEqual([]);

  // Steps can still be added later, and taken out again.
  await page.getByRole("link", { name: "Edytuj" }).click();
  await page.getByRole("button", { name: "Dodaj krok" }).click();
  await step(page, 1).fill("Gotować.");
  await saveButton(page).click();
  await expect(section(page, "Sposób przygotowania").getByText("Gotować.")).toBeVisible();
});

test("an unfinished recipe survives a reload and a visit to another page", async ({
  page,
}) => {
  const name = `Bigos ${word()}`;
  await page.goto("/dodaj/recznie");
  await fillRecipe(page, name, ["kapusta", "grzyby"]);

  await page.reload();
  await expect(question(page)).toBeVisible();
  await expect(page.getByText(`„${name}”`)).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await page.getByRole("button", { name: "Wróć do przepisu" }).click();
  await expect(ingredient(page, 2)).toHaveValue("grzyby");

  await page.getByRole("navigation").getByRole("link", { name: "Ulubione" }).click();
  await expect(title(page, "Ulubione przepisy")).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "Dodaj" }).click();
  await expect(question(page)).toBeVisible();
  await page.getByRole("link", { name: "Wróć do przepisu" }).click();
  await expect(ingredient(page, 1)).toHaveValue("kapusta");
  await expect(page).toHaveURL("/dodaj/recznie");

  await page.goto("/dodaj/recznie");
  await page.getByRole("button", { name: "Usuń niedokończony przepis" }).click();
  await page.getByRole("button", { name: "Zostaw przepis" }).click();
  await expect(question(page)).toBeVisible();
  await page.getByRole("button", { name: "Usuń niedokończony przepis" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Usuń niedokończony przepis" })
    .click();
  await expect(page.getByRole("textbox", { name: "Nazwa przepisu" })).toHaveValue("");
  await page.reload();
  await expect(question(page)).toBeHidden();
});

test("an unfinished correction waits on the page of its recipe", async ({ page }) => {
  await addRecipe(page, `Rosół ${word()}`);
  await page.getByRole("link", { name: "Edytuj" }).click();
  await step(page, 1).fill("Gotować trzy godziny.");
  await page.getByRole("button", { name: "Wstecz" }).click();
  await expect(question(page)).toBeVisible();
  await expect(page.getByText("Wymieszać.")).toBeVisible();
  await page.getByRole("link", { name: "Wróć do przepisu" }).click();
  await expect(step(page, 1)).toHaveValue("Gotować trzy godziny.");
  await saveButton(page).click();
  await expect(page.getByText("Gotować trzy godziny.")).toBeVisible();
  await expect(question(page)).toBeHidden();
});

test("asks before it saves a recipe that is already there", async ({ page }) => {
  const name = `Szarlotka ${word()}`;
  const first = await addRecipe(page, name, ["jabłka", "mąka krupczatka"]);
  await page.goto("/dodaj/recznie");
  await fillRecipe(page, name.toUpperCase(), ["kruche ciasto"]);
  await saveButton(page).click();

  const dialog = page.getByRole("dialog", { name: "Masz już podobny przepis" });
  await expect(dialog.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveText(["jabłka", "mąka krupczatka"]);
  expect(await problems(page)).toEqual([]);
  await dialog.getByRole("link", { name: "Zobacz ten przepis" }).click();
  await expect(page).toHaveURL(first);
  await page.getByRole("button", { name: "Wstecz" }).click();
  await page.getByRole("button", { name: "Wróć do przepisu" }).click();

  await saveButton(page).click();
  await dialog.getByRole("button", { name: "Zapisz mimo to" }).click();
  await expect(title(page, name.toUpperCase())).toBeVisible();
  expect(page.url()).not.toContain(first);
});

test("newer changes are not overwritten without a question", async ({
  page,
  context,
}) => {
  const name = `Pierogi ${word()}`;
  const path = await addRecipe(page, name);
  const other = await context.newPage();
  for (const window of [page, other]) {
    await window.goto(`${path}/popraw`);
    await expect(step(window, 1)).toHaveValue("Wymieszać.");
  }
  // Both windows share the storage of drafts, as two windows of one browser do.
  await step(other, 1).fill("Z drugiego okna.");
  await saveButton(other).click();
  await expect(other.getByText("Z drugiego okna.")).toBeVisible();

  await step(page, 1).fill("Z pierwszego okna.");
  await saveButton(page).click();
  const dialog = page.getByRole("dialog", {
    name: "Ten przepis zmienił się w międzyczasie",
  });
  await expect(dialog).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await other.reload();
  await expect(other.getByText("Z drugiego okna.")).toBeVisible();

  await dialog.getByRole("button", { name: "Wróć do pisania" }).click();
  await expect(step(page, 1)).toHaveValue("Z pierwszego okna.");
  await saveButton(page).click();
  await dialog.getByRole("button", { name: "Zapisz moją wersję" }).click();
  await expect(toast(page)).toBeVisible();
  await expect(page.getByText("Z pierwszego okna.")).toBeVisible();
});

test("a new favourite is no reason for a question", async ({ page, context }) => {
  const name = `Kompot ${word()}`;
  const path = await addRecipe(page, name);
  await page.goto(`${path}/popraw`);
  await step(page, 1).fill("Zagotować.");
  const other = await context.newPage();
  await other.goto(path);
  await other.getByRole("button", { name: `Do ulubionych: ${name}` }).click();
  await expect(other.getByRole("button", { name: `Ulubiony: ${name}` })).toBeVisible();
  await other.waitForLoadState("networkidle");
  await saveButton(page).click();
  await expect(page.getByText("Zagotować.")).toBeVisible();
  await expect(page.getByRole("button", { name: `Ulubiony: ${name}` })).toBeVisible();
});

test("a lost connection loses nothing and creates nothing twice", async ({ page }) => {
  const name = `Barszcz ${word()}`;
  await page.goto("/dodaj/recznie");
  await fillRecipe(page, name);

  await page.route("**/api/recipes", (route) => route.abort());
  await saveButton(page).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("Brak połączenia.");
  await expect(ingredient(page, 1)).toHaveValue("mąka");

  // The server saves the recipe, but its answer does not arrive.
  await page.unroute("**/api/recipes");
  await page.route("**/api/recipes", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await saveButton(page).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("Brak połączenia.");
  await step(page, 1).fill("Zakwasić.");

  await page.unroute("**/api/recipes");
  await saveButton(page).click();
  await expect(title(page, name)).toBeVisible();
  await expect(page.getByText("Zakwasić.")).toBeVisible();
  await page.goto(`/?szukaj=${name.split(" ")[1]}`);
  await expect(page.getByText("Znaleziono: 1")).toBeVisible();
});

test("says so when the device cannot keep an unfinished recipe", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = (key) => {
      if (key.startsWith("recipe-draft:")) {
        throw new DOMException("Full", "QuotaExceededError");
      }
    };
  });
  const name = `Bigos ${word()}`;
  await page.goto("/dodaj/recznie");
  const warning = page.getByText("To urządzenie nie może zachować");
  await expect(warning).toBeHidden();
  await fillRecipe(page, name);
  await expect(warning).toBeVisible();

  // The recipe itself can still be saved.
  await saveButton(page).click();
  await expect(title(page, name)).toBeVisible();
});

test("text areas grow in browsers without field-sizing", async ({ page }) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (...args: string[]) =>
      args[0] !== "field-sizing" && supports(...(args as [string, string]));
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "textarea { field-sizing: fixed !important }";
      document.head.append(style);
    });
  });
  await page.goto("/dodaj/recznie");
  const heights = () =>
    step(page, 1).evaluate((area) => [area.clientHeight, area.scrollHeight]);
  const [before] = await heights();
  await step(page, 1).fill("Mieszać powoli. ".repeat(60));
  const [after, needed] = await heights();
  expect(after).toBeGreaterThan(before! * 1.5);
  expect(after).toBeGreaterThanOrEqual(needed!);
  await ingredient(page, 1).fill("bardzo długi opis składnika ".repeat(9));
  const [line, text] = await ingredient(page, 1).evaluate((area) => [
    area.clientHeight,
    area.scrollHeight,
  ]);
  expect(line).toBeGreaterThanOrEqual(text);
});

for (const [appearance, textSize] of [
  ["light", "standard"],
  ["dark", "extra-large"],
] as const) {
  test(`${appearance}, ${textSize} text: form and recipe fit every width`, async ({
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
    const check = async (what: string) => {
      for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const found = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          small: [...document.querySelectorAll("main button, main a, main textarea")]
            .filter((target) => {
              const { width, height } = target.getBoundingClientRect();
              return width > 0 && (width < 48 || height < 48);
            })
            .map((target) => target.outerHTML),
        }));
        expect(found, `${what} at ${width}px`).toEqual({ overflow: 0, small: [] });
      }
      expect(await problems(page), what).toEqual([]);
    };

    await page.goto("/dodaj");
    await expect(title(page, "Dodaj przepis")).toBeVisible();
    await check("ways to add");
    await page.goto("/dodaj/recznie");
    await fillRecipe(page, `Zupa ${word()}`, ["Konstantynopolitańczykiewiczówna", "sól"]);
    await page.getByRole("button", { name: "Dodaj grupę składników" }).click();
    await page.getByRole("button", { name: "Zmień kolejność składników" }).click();
    for (const name of [/^Kategorie/, /^Tagi/]) {
      await page.getByRole("button", { name }).click();
    }
    await expect(page.getByRole("button", { name: "Zupy", exact: true })).toBeVisible();
    await check("form");
    await saveButton(page).click();
    await expect(toast(page)).toBeVisible();
    await expect(section(page, "Składniki")).toBeVisible();
    await check("recipe");
    for (const width of [320, 360, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const boxes = await Promise.all(
        [
          page.getByRole("link", { name: "Edytuj" }),
          page.getByRole("button", { name: "Drukuj" }),
          page.getByRole("button", { name: "Do kosza" }),
        ].map((action) => action.boundingBox()),
      );
      expect(new Set(boxes.map((box) => box!.y)).size, `one row at ${width}px`).toBe(1);
      const text = (await page.locator("article").boundingBox())!;
      expect(boxes[2]!.x + boxes[2]!.width, `${width}px`).toBeLessThanOrEqual(
        text.x + text.width + 1,
      );
    }
  });
}
