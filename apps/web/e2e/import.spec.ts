import { randomInt, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { FAKE_OPENAI } from "../playwright.config";
import { expect, test } from "./fixtures";

/*
 * Imports go through the real pages, API, database and storage. Only OpenAI is replaced, by
 * apps/api/test/e2e-openai.ts, which answers with what a test has told it before. How well the
 * AI reads is measured by `pnpm evaluate:recognition`, and not here.
 */
const MARK = "[e2e]";

const word = () =>
  [...randomUUID().replace(/\W/g, "")]
    .map((c) => String.fromCharCode(97 + (c.charCodeAt(0) % 26)))
    .join("");

type Doubt = {
  fieldPath: string;
  originalFragment: string;
  suggestedReading: string | null;
  reason: string;
  sourceImageIndex: number | null;
};

/** One recipe in the answer of the AI. */
function found(
  name: string,
  {
    ingredients = [`${word()} mąki`, `${word()} cukru`],
    steps = ["Wymieszać.", "Piec 40 minut."],
    images = [0],
    doubts = [] as Doubt[],
  } = {},
) {
  return {
    name,
    ingredientGroups: [
      { name: null, ingredients: ingredients.map((text) => ({ text })) },
    ],
    steps: steps.map((text) => ({ text })),
    tips: [],
    sourceImageIndexes: images,
    uncertainties: doubts,
  };
}

type Found = ReturnType<typeof found>;

/** The material of one test, and what the AI says about it. */
class Material {
  readonly code = randomInt(1, 65_536);

  private async tell(instruction: object) {
    await fetch(`${FAKE_OPENAI}/answers/${this.code}`, {
      method: "PUT",
      body: JSON.stringify(instruction),
    });
  }
  isRunning = () => this.tell({ status: "running" });
  isDown = () => this.tell({ status: "down" });
  /** Never in the correct shape. */
  isNonsense = () => this.tell({ status: "done", text: "Nie wiem." });
  finds = (...recipes: Found[]) =>
    this.tell({ status: "done", text: JSON.stringify({ recipes, warnings: [] }) });

  readonly text = `${MARK} KOD-${this.code} ${word()}`;

  /** Pages whose upper edge holds the code as black and white fields. */
  async photos(page: Page, count = 1) {
    const urls = await page.evaluate(
      ({ code, count }) =>
        Array.from({ length: count }, (_, index) => {
          const canvas = Object.assign(document.createElement("canvas"), {
            width: 960,
            height: 1280,
          });
          const context = canvas.getContext("2d")!;
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, 960, 1280);
          context.fillStyle = "#000000";
          for (let bit = 0; bit < 16; bit += 1) {
            if (code & (1 << bit)) context.fillRect(bit * 60, 0, 60, 160);
          }
          context.fillStyle = "#33415c";
          context.font = "italic 46px serif";
          const lines = ["Sernik babci Zosi", "300 g mąki", "250 g cukru", "4 jajka"];
          lines.forEach((line, row) => context.fillText(line, 90, 300 + row * 90));
          context.font = "20px sans-serif";
          context.fillText(`${index + 1} ${crypto.randomUUID()}`, 90, 1200);
          return canvas.toDataURL("image/jpeg", 0.92);
        }),
      { code: this.code, count },
    );
    return urls.map((url, index) => ({
      name: `strona-${index + 1}.jpg`,
      mimeType: "image/jpeg",
      buffer: Buffer.from(url.split(",")[1]!, "base64"),
    }));
  }
}

const title = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name, exact: true });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const nameField = (page: Page) => page.getByRole("textbox", { name: "Nazwa przepisu" });
const ingredient = (page: Page, number: number) =>
  page.getByRole("textbox", { name: `Składnik ${number}`, exact: true });
const storedPages = (page: Page) =>
  page
    .getByRole("list", { name: "Zdjęcia przepisu" })
    .locator('img[src*="/api/photos/"]');
const openDoubts = (page: Page) => page.locator("[data-open-doubt]");
const card = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Znalezione przepisy" })
    .getByRole("listitem")
    .filter({ hasText: name });
/** The AI is asked every few seconds, so its answer takes a moment. */
const READING = { timeout: 40_000 };

async function uploadPhotos(page: Page, material: Material, count = 1) {
  await page.goto("/dodaj/zdjecia");
  await page
    .locator("main [data-photo-input=gallery][multiple]")
    .setInputFiles(await material.photos(page, count));
  await expect(storedPages(page)).toHaveCount(count);
}

async function readPhotos(page: Page, material: Material, count = 1) {
  await uploadPhotos(page, material, count);
  await button(page, "Odczytaj przepis").click();
}

async function readText(page: Page, material: Material) {
  await page.goto("/dodaj/tekst");
  await page.getByRole("textbox", { name: "Wklej treść przepisu" }).fill(material.text);
  await button(page, "Uporządkuj przepis").click();
}

async function writeNotes(page: Page) {
  const open = page.getByRole("button", { name: /^Moje notatki/ });
  if ((await open.getAttribute("aria-expanded")) === "false") await open.click();
  await page.getByRole("textbox", { name: "Moje notatki" }).fill(MARK);
}

/** How many recipes with this name are in the cookbook. */
async function published(page: Page, name: string): Promise<number> {
  const answer = await page.request.get(
    `/api/recipes?search=${encodeURIComponent(name)}&limit=10`,
  );
  expect(answer.status()).toBe(200);
  const { recipes } = (await answer.json()) as { recipes: { name: string }[] };
  return recipes.filter((recipe) => recipe.name === name).length;
}

async function problems(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(({ effect }) => effect?.getComputedTiming().iterations === Infinity),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

test("a photographed recipe is read, checked against the photograph and saved", async ({
  page,
}) => {
  test.slow();
  const name = `Sernik ${word()}`;
  const [flour, sugar] = [word(), word()];
  const material = new Material();
  await material.isRunning();
  await uploadPhotos(page, material, 2);
  expect(await problems(page)).toEqual([]);
  // The preview is large enough to see whether the photograph is sharp.
  const preview = page.getByRole("button", { name: "Powiększ: Strona 1" }).first();
  expect((await preview.boundingBox())!.height).toBeGreaterThan(300);
  await button(page, "Odczytaj przepis").click();

  await expect(title(page, "Odczytuję przepis…")).toBeVisible();
  await expect(page.getByText("To może chwilę potrwać.")).toBeVisible();
  await expect(page.getByText(/%/)).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  expect(await problems(page)).toEqual([]);

  // The user leaves, and the reading goes on.
  await page.goto("/");
  await material.finds(
    found(name, {
      ingredients: [`[?] g ${flour}`, `250 g ${sugar}`, "4 jajka"],
      images: [0, 1],
      doubts: [
        {
          fieldPath: "ingredientGroups.0.ingredients.0.text",
          originalFragment: "3?0 g",
          suggestedReading: "300 g",
          reason: "Środkowa cyfra jest rozmazana.",
          sourceImageIndex: 1,
        },
        {
          fieldPath: "steps.1.text",
          originalFragment: "40",
          suggestedReading: null,
          reason: "",
          sourceImageIndex: 0,
        },
      ],
    }),
  );
  await page.goto("/dodaj");
  const waiting = page
    .getByRole("region", { name: "Niedokończone odczyty" })
    .getByRole("group", { name });
  await expect(waiting).toBeVisible(READING);
  expect(await problems(page)).toEqual([]);
  await waiting.getByRole("link", { name: "Wróć do odczytu" }).click();

  await expect(title(page, "Sprawdź przepis")).toBeVisible();
  await expect(
    page.getByText("Sprawdź, czy wszystko zostało dobrze odczytane."),
  ).toBeVisible();
  await expect(nameField(page)).toHaveValue(name);
  // The unclear quantity was not replaced by the guess.
  await expect(ingredient(page, 1)).toHaveValue(`[?] g ${flour}`);
  await expect(page.getByText("Sprawdź tę ilość na zdjęciu.")).toBeVisible();
  await expect(page.getByText("Może to być: „300 g”")).toBeVisible();
  await expect(openDoubts(page)).toHaveCount(2);
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
  expect(await problems(page)).toEqual([]);

  await expect(page.locator("[data-action-bar]").getByRole("button")).toHaveText([
    "Zapisz przepis",
    "Anuluj",
  ]);
  await expect(page.getByRole("navigation", { name: "Główna nawigacja" })).toBeHidden();

  // The original is only there to look at. A press on a photograph enlarges it.
  await expect(page.locator("[data-photo-input][multiple]")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^(Obróć|Zamień|Zrób ponownie|Usuń): Strona/ }),
  ).toHaveCount(0);
  await button(page, "Strona 2").click();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Strona 2 z 2" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  // It cannot be saved before the uncertain places are settled.
  await writeNotes(page);
  await button(page, "Zapisz przepis").click();
  await expect(page.getByText("Popraw zaznaczone miejsca")).toBeVisible();
  await expect(openDoubts(page).first().getByRole("button").first()).toBeFocused();
  expect(await published(page, name)).toBe(0);

  // The photograph opens at the right page, and closing it changes nothing behind.
  const scroll = await page.evaluate(() => scrollY);
  await openDoubts(page)
    .first()
    .getByRole("button", { name: "Zobacz na zdjęciu" })
    .click();
  const viewer = page.getByRole("dialog");
  await expect(viewer.getByRole("heading", { name: "Strona 2 z 2" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  expect(await page.evaluate(() => scrollY)).toBe(scroll);

  // The mark follows its line when the order changes.
  await button(page, "Zmień kolejność składników").click();
  await button(page, `Przenieś niżej: [?] g ${flour}`).click();
  await expect(ingredient(page, 2)).toHaveValue(`[?] g ${flour}`);
  await expect(
    page.locator("li[data-line]").nth(1).locator("[data-open-doubt]"),
  ).toBeVisible();
  await ingredient(page, 2).fill(`350 g ${flour}`);
  await expect(page.getByText("Poprawione.")).toBeVisible();
  await expect(openDoubts(page)).toHaveCount(1);

  // "Anuluj" leaves, and what was read and corrected waits. So it does after a reload.
  await button(page, "Anuluj").click();
  await expect(title(page, "Dodaj przepis")).toBeVisible();
  await expect(page.getByText("Przepis czeka na stronie „Dodaj przepis”.")).toBeVisible();
  await waiting.getByRole("link", { name: "Wróć do odczytu" }).click();
  await expect(ingredient(page, 2)).toHaveValue(`350 g ${flour}`);
  await page.reload();
  await expect(ingredient(page, 2)).toHaveValue(`350 g ${flour}`);
  await expect(openDoubts(page)).toHaveCount(1);
  await openDoubts(page).getByRole("button", { name: "Zostaw tak, jak jest" }).click();
  await expect(page.getByText("Potwierdzone.")).toBeVisible();
  await expect(openDoubts(page)).toHaveCount(0);
  expect(await published(page, name)).toBe(0);

  await button(page, "Zapisz przepis").click();
  await expect(page.getByText("Przepis został zapisany.")).toBeVisible();
  await expect(title(page, name)).toBeVisible();
  await expect(page.getByText(`350 g ${flour}`)).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Oryginalny przepis" }).getByRole("listitem"),
  ).toHaveCount(2);
  expect(await published(page, name)).toBe(1);
  await page.goto("/dodaj");
  await expect(waiting).toHaveCount(0);
});

test("a pasted text is put in order, and a lost connection loses nothing", async ({
  page,
  isMobile,
}) => {
  test.slow();
  const name = `Zupa ${word()}`;
  const material = new Material();
  await material.finds(
    found(name, {
      images: [],
      steps: ["Gotować."],
      doubts: [
        {
          fieldPath: "name",
          originalFragment: name,
          suggestedReading: null,
          reason: "",
          sourceImageIndex: null,
        },
      ],
    }),
  );
  await page.goto("/dodaj/tekst");
  const field = page.getByRole("textbox", { name: "Wklej treść przepisu" });
  await button(page, "Uporządkuj przepis").click();
  await expect(page.getByText("Wklej tekst przepisu.")).toBeVisible();
  await expect(field).toBeFocused();
  expect(await problems(page)).toEqual([]);

  await field.fill(material.text);
  await page.route("**/api/recognitions", (route) => route.abort());
  await button(page, "Uporządkuj przepis").click();
  await expect(page.getByText("Brak połączenia.")).toBeVisible({ timeout: 15_000 });
  await page.unroute("**/api/recognitions");
  await page.goto("/dodaj");
  await page.getByRole("link", { name: /Czeka tu tekst/ }).click();
  await expect(field).toHaveValue(material.text);
  await button(page, "Uporządkuj przepis").click();

  await expect(title(page, "Sprawdź przepis")).toBeVisible(READING);
  await expect(page.getByText("Sprawdź tę nazwę we wklejonym tekście.")).toBeVisible();
  // Beside the form or, on a phone, in a section of its own.
  if (isMobile) await button(page, "Wklejony tekst").click();
  await expect(
    page.getByText(material.text).filter({ visible: true }).first(),
  ).toBeVisible();
  await button(page, "Zobacz tekst").click();
  await expect(page.getByRole("dialog").getByText(material.text)).toBeVisible();
  await button(page, "Zamknij").click();
  await button(page, "Zostaw tak, jak jest").click();
  await ingredient(page, 1).fill("moja poprawka");
  await writeNotes(page);

  // The recipe is saved, but its answer never arrives.
  await page.route("**/api/recognitions/*/save", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await button(page, "Zapisz przepis").click();
  await expect(page.getByText("Brak połączenia.")).toBeVisible({ timeout: 15_000 });
  await expect(ingredient(page, 1)).toHaveValue("moja poprawka");
  await page.unroute("**/api/recognitions/*/save");
  await button(page, "Zapisz przepis").click();
  await expect(title(page, name)).toBeVisible();
  await expect(page.getByText("moja poprawka")).toBeVisible();
  // The second press has not saved it twice.
  expect(await published(page, name)).toBe(1);
});

test("a recipe without preparation steps is saved as it is", async ({ page }) => {
  test.slow();
  const name = `Kompot ${word()}`;
  const material = new Material();
  await material.finds(found(name, { images: [], steps: [] }));
  await readText(page, material);
  await expect(title(page, "Sprawdź przepis")).toBeVisible(READING);
  await expect(page.getByText(/Nie znaleziono/)).toHaveCount(0);
  await writeNotes(page);
  await button(page, "Zapisz przepis").click();
  await expect(title(page, name)).toBeVisible();
  expect(await published(page, name)).toBe(1);
});

test("a recipe that the cookbook has already is shown before saving", async ({
  page,
}) => {
  test.slow();
  const name = `Pierogi ${word()}`;
  const recipe = found(name, { images: [], steps: ["Ulepić."] });
  for (const expected of [1, 2]) {
    const material = new Material();
    await material.finds(recipe);
    await readText(page, material);
    await expect(title(page, "Sprawdź przepis")).toBeVisible(READING);
    await writeNotes(page);
    await button(page, "Zapisz przepis").click();
    if (expected === 2) {
      const dialog = page.getByRole("dialog", { name: "Masz już podobny przepis" });
      await expect(dialog.getByRole("heading", { name, exact: true })).toBeVisible();
      expect(await published(page, name)).toBe(1);
      await dialog.getByRole("button", { name: "Zapisz mimo to" }).click();
    }
    await expect(title(page, name)).toBeVisible();
    expect(await published(page, name)).toBe(expected);
  }
});

test("several recipes are checked, left out, and saved one by one or together", async ({
  page,
}) => {
  test.slow();
  const names = [`Babka ${word()}`, `Rosół ${word()}`, `Kompot ${word()}`];
  const [first, second, third] = names as [string, string, string];
  const material = new Material();
  await material.finds(
    found(first, { images: [0] }),
    found(second, { images: [0, 1] }),
    found(third, { images: [1] }),
  );
  await readPhotos(page, material, 2);
  await expect(title(page, "Znaleziono 3 przepisy")).toBeVisible(READING);
  for (const name of names)
    await expect(card(page, name)).toContainText("Do sprawdzenia");
  await expect(card(page, second)).toContainText("Strony: 1, 2");
  await expect(page.getByRole("button", { name: /^Zapisz/ })).toHaveCount(0);
  expect(await problems(page)).toEqual([]);

  await card(page, third).getByRole("button", { name: "Nie dodawaj" }).click();
  await expect(card(page, third)).toContainText("Pominięty");
  await card(page, third).getByRole("button", { name: "Przywróć" }).click();
  await expect(card(page, third)).toContainText("Do sprawdzenia");
  await card(page, third).getByRole("button", { name: "Nie dodawaj" }).click();
  await expect(card(page, third)).toContainText("Pominięty");

  for (const name of [first, second]) {
    await card(page, name).getByRole("link", { name: "Sprawdź przepis" }).click();
    await expect(nameField(page)).toHaveValue(name);
    await writeNotes(page);
    await button(page, "Sprawdzone, zapiszę później").click();
    await expect(title(page, "Znaleziono 3 przepisy")).toBeVisible();
    await expect(card(page, name)).toContainText("Sprawdzony, jeszcze niezapisany");
  }
  expect(await Promise.all(names.map((name) => published(page, name)))).toEqual([
    0, 0, 0,
  ]);

  // A later correction has to be checked again, and is never saved behind the user's back.
  await card(page, first).getByRole("link", { name: "Popraw" }).click();
  await ingredient(page, 1).fill("poprawione później");
  await page.goBack();
  await expect(card(page, first)).toContainText("Do sprawdzenia");
  await card(page, first).getByRole("link", { name: "Sprawdź przepis" }).click();
  await expect(ingredient(page, 1)).toHaveValue("poprawione później");
  await button(page, "Sprawdzone, zapiszę później").click();
  await expect(card(page, first)).toContainText("Sprawdzony, jeszcze niezapisany");

  await button(page, "Zapisz wszystkie sprawdzone (2)").click();
  await expect(page.getByText("Przepisy zostały zapisane.")).toBeVisible();
  await expect(card(page, first)).toContainText("Zapisany w książce");
  await expect(page.getByText("Wszystko gotowe.")).toBeVisible();
  expect(await Promise.all(names.map((name) => published(page, name)))).toEqual([
    1, 1, 0,
  ]);

  // Both recipes show the photograph that they share.
  const originals = page
    .getByRole("region", { name: "Oryginalny przepis" })
    .getByRole("listitem");
  await card(page, second).getByRole("link", { name: "Zobacz przepis" }).click();
  await expect(title(page, second)).toBeVisible();
  await expect(originals).toHaveCount(2);
  const shared = await originals.locator("img").first().getAttribute("src");
  await page.goBack();
  await card(page, first).getByRole("link", { name: "Zobacz przepis" }).click();
  await expect(title(page, first)).toBeVisible();
  await expect(originals).toHaveCount(1);
  expect(await originals.locator("img").getAttribute("src")).toBe(shared);
});

test("wrongly separated recipes are merged, and a wrongly combined one is split", async ({
  page,
}) => {
  test.slow();
  const [cake, cream] = [`Tort ${word()}`, `Krem ${word()}`];
  const butter = `${word()} masła`;
  const material = new Material();
  await material.finds(
    found(cake, { steps: ["Upiec."] }),
    found(cream, {
      ingredients: [butter],
      steps: ["Ubić."],
      doubts: [
        {
          fieldPath: "ingredientGroups.0.ingredients.0.text",
          originalFragment: butter,
          suggestedReading: null,
          reason: "Niewyraźne.",
          sourceImageIndex: 0,
        },
      ],
    }),
  );
  await readPhotos(page, material);
  await expect(title(page, "Znaleziono 2 przepisy")).toBeVisible(READING);

  await button(page, "To jeden przepis? Połącz").click();
  const merging = page.getByRole("dialog", { name: "Połącz przepisy" });
  await merging.getByRole("button", { name: "Połącz w jeden" }).click();
  await expect(merging.getByText("Zaznacz co najmniej dwa przepisy.")).toBeVisible();
  await merging.getByRole("checkbox", { name: cake }).check({ force: true });
  await merging.getByRole("checkbox", { name: cream }).check({ force: true });
  expect(await problems(page)).toEqual([]);
  await merging.getByRole("button", { name: "Połącz w jeden" }).click();

  // One recipe is left, so its review opens. The doubt has come along.
  await expect(title(page, "Sprawdź przepis")).toBeVisible();
  await expect(nameField(page)).toHaveValue(cake);
  await expect(page.getByRole("textbox", { name: "Nazwa grupy" }).last()).toHaveValue(
    cream,
  );
  await expect(ingredient(page, 3)).toHaveValue(butter);
  await expect(openDoubts(page)).toHaveCount(1);
  await writeNotes(page);

  await button(page, "To są dwa przepisy? Podziel").click();
  const splitting = page.getByRole("dialog", { name: "Podziel na dwa przepisy" });
  await splitting.getByRole("textbox", { name: "Nazwa drugiego przepisu" }).fill(cream);
  await splitting.getByRole("checkbox", { name: butter }).check({ force: true });
  await splitting.getByRole("checkbox", { name: "Ubić." }).check({ force: true });
  expect(await problems(page)).toEqual([]);
  await splitting.getByRole("button", { name: "Podziel przepis" }).click();

  await expect(title(page, "Znaleziono 2 przepisy")).toBeVisible();
  await card(page, cream).getByRole("link", { name: "Sprawdź przepis" }).click();
  await expect(ingredient(page, 1)).toHaveValue(butter);
  await expect(openDoubts(page)).toHaveCount(1);
  await button(page, "Zostaw tak, jak jest").click();
  await writeNotes(page);
  await button(page, "Zapisz przepis").click();
  await expect(page.getByText("Przepis został zapisany.")).toBeVisible();
  await expect(title(page, "Znaleziono 2 przepisy")).toBeVisible();
  await expect(card(page, cream)).toContainText("Zapisany w książce");

  await card(page, cake).getByRole("link", { name: "Sprawdź przepis" }).click();
  // The notes typed before the split are still there.
  await expect(page.getByRole("textbox", { name: "Moje notatki" })).toHaveValue(MARK);
  await expect(openDoubts(page)).toHaveCount(0);
  await expect(ingredient(page, 3)).toHaveCount(0);
  await button(page, "Zapisz przepis").click();
  await expect(card(page, cake)).toContainText("Zapisany w książce");
  expect(await published(page, cake)).toBe(1);
});

test("a failed reading keeps the photographs and offers ways to go on", async ({
  page,
}) => {
  test.slow();
  const material = new Material();
  await material.finds();
  await readPhotos(page, material);
  await expect(page.getByText("Nie udało się odczytać przepisu.")).toBeVisible(READING);
  await expect(
    page.getByText("Spróbuj zrobić wyraźniejsze zdjęcie lub wpisz przepis ręcznie."),
  ).toBeVisible();
  expect(await problems(page)).toEqual([]);

  // Back to the photographs, which are all still there.
  await button(page, "Zmień zdjęcia").click();
  await expect(storedPages(page)).toHaveCount(1);
  await button(page, "Odczytaj przepis").click();
  await expect(page.getByText("Nie udało się odczytać przepisu.")).toBeVisible(READING);

  const name = `Placek ${word()}`;
  await button(page, "Wpisz przepis ręcznie").click();
  await expect(title(page, "Wpisz przepis")).toBeVisible();
  await expect(button(page, "Strona 1")).toBeVisible();
  await nameField(page).fill(name);
  await ingredient(page, 1).fill(`${word()} mąki`);
  await page.getByRole("textbox", { name: "Krok 1", exact: true }).fill("Upiec.");
  await writeNotes(page);
  await button(page, "Zapisz przepis").click();
  await expect(title(page, name)).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Oryginalny przepis" }).getByRole("listitem"),
  ).toHaveCount(1);
});

test("a reading that the service refuses for now can be started again", async ({
  page,
}) => {
  test.slow();
  const name = `Bigos ${word()}`;
  const material = new Material();
  await material.isDown();
  await readText(page, material);
  await expect(page.getByText("Na razie się nie udało.")).toBeVisible(READING);
  await expect(page.getByText("Tekst jest bezpiecznie zachowany.")).toBeVisible();
  await material.finds(found(name, { images: [] }));
  await button(page, "Spróbuj teraz").click();
  await expect(nameField(page)).toHaveValue(name, READING);

  // An import that nobody wants is removed after a question, and nothing was published.
  await page.goto("/dodaj");
  const waiting = page
    .getByRole("region", { name: "Niedokończone odczyty" })
    .getByRole("group", { name });
  await waiting.getByRole("button", { name: "Usuń ten odczyt" }).click();
  await page.getByRole("button", { name: "Usuń odczyt", exact: true }).click();
  await expect(waiting).toHaveCount(0);
  expect(await published(page, name)).toBe(0);
});

test("the review fits on every screen, also with large text and dark colours", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The sizes are set here.");
  test.slow();
  const names = [`Makowiec ${word()}`, `Piernik ${word()}`];
  const material = new Material();
  await material.finds(
    ...names.map((name) =>
      found(name, {
        images: [0, 1],
        ingredients: ["[?] g mąki", "cukier"],
        doubts: [
          {
            fieldPath: "ingredientGroups.0.ingredients.0.text",
            originalFragment: "3?0 g",
            suggestedReading: "300 g",
            reason: "Cyfra jest rozmazana.",
            sourceImageIndex: 1,
          },
        ],
      }),
    ),
  );
  await readPhotos(page, material, 2);
  await expect(title(page, "Znaleziono 2 przepisy")).toBeVisible(READING);
  const list = page.url();
  await card(page, names[0]!).getByRole("link", { name: "Sprawdź przepis" }).click();
  await expect(openDoubts(page)).toHaveCount(1);
  const review = page.url();

  const panel = page.getByRole("complementary", { name: "Oryginał" });
  for (const look of ["light", "dark"] as const) {
    if (look === "dark") {
      await page.goto("/wiecej/wyglad");
      await page.getByRole("radio", { name: "Ciemny" }).check({ force: true });
      await page.getByRole("radio", { name: "Bardzo duża" }).check({ force: true });
    }
    for (const width of [320, 390, 768, 1024, 1280]) {
      const where = `${look} ${width}`;
      await page.setViewportSize({ width, height: width < 700 ? 740 : 900 });
      for (const address of [list, review]) {
        await page.goto(address);
        await expect(
          address === list ? card(page, names[0]!) : openDoubts(page),
        ).toBeVisible();
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${where} ${address}`).toBeLessThanOrEqual(0);
        expect(await problems(page), `${where} ${address}`).toEqual([]);
      }
      if (look === "light") {
        // Beside the form where there is room. The section with the original is always there.
        await expect(panel).toBeVisible({ visible: width >= 1024 });
        await expect(button(page, "Strona 1")).toBeVisible();
      }
    }
  }
});
