import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * The photographs go through the real form, API, database and storage. The mark at the start
 * of the notes lets `pnpm fixtures clean` remove the recipes. Their photographs then belong
 * to nothing, and the API deletes them after their last day.
 */
const MARK = "[e2e]";
const IPHONE_PHOTO = join(import.meta.dirname, "../../api/test/images/iphone.heic");

const word = () =>
  [...randomUUID().replace(/\W/g, "")]
    .map((c) => String.fromCharCode(97 + (c.charCodeAt(0) % 26)))
    .join("");

type TestPhoto = { name: string; mimeType: string; buffer: Buffer };

/** Pages with a large number, all different, so that each is a file of its own. */
async function makePhotos(
  page: Page,
  count: number,
  size = { width: 900, height: 1200 },
): Promise<TestPhoto[]> {
  const files = await page.evaluate(
    ({ count, size }) => {
      const urls: string[] = [];
      for (let number = 1; number <= count; number += 1) {
        const canvas = Object.assign(document.createElement("canvas"), size);
        const context = canvas.getContext("2d")!;
        context.fillStyle = "#f7efdc";
        context.fillRect(0, 0, size.width, size.height);
        context.fillStyle = `hsl(${Math.random() * 360} 60% 35%)`;
        context.fillRect(40, 40, size.width - 80, 90);
        context.font = "400px sans-serif";
        context.fillText(String(number), size.width / 3, size.height / 1.7);
        context.font = "24px sans-serif";
        for (let line = 0; line < 12; line += 1) {
          context.fillText(`${crypto.randomUUID()} szklanka mąki`, 60, 780 + line * 32);
        }
        urls.push(canvas.toDataURL("image/jpeg", 0.9));
      }
      return urls;
    },
    { count, size },
  );
  return files.map((url, index) => ({
    name: `strona-${index + 1}.jpg`,
    mimeType: "image/jpeg",
    buffer: Buffer.from(url.split(",")[1]!, "base64"),
  }));
}

const region = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });
const pages = (page: Page) =>
  page.getByRole("list", { name: "Zdjęcia przepisu" }).getByRole("listitem");
const readyPages = (page: Page) =>
  pages(page).filter({ has: page.locator('img[src*="/api/photos/"]') });
/** The names of everything that can be pressed for the photographs that were just chosen. */
const actions = (page: Page) =>
  page
    .locator("main")
    .getByRole("button", { name: /zdjęci|^Zrób|^Zamień|^Usuń|^Obróć|ręcznie/ })
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent),
    );
const gallery = (page: Page) => page.locator("main [data-photo-input=gallery][multiple]");
/** Which photograph is on which page, told by its address. */
const order = (page: Page) =>
  pages(page)
    .locator("img")
    .evaluateAll((images) =>
      images.map((image) => /photos\/([^/]+)/.exec((image as HTMLImageElement).src)?.[1]),
    );

async function problems(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

/** Fills in what a recipe needs beside its photographs, and saves it. */
async function finishRecipe(page: Page, name: string) {
  await page.getByRole("textbox", { name: "Nazwa przepisu" }).fill(name);
  await page
    .getByRole("textbox", { name: "Składnik 1", exact: true })
    .fill(`mąka ${word()}`);
  await page.getByRole("textbox", { name: "Krok 1", exact: true }).fill("Wymieszać.");
  await page.getByRole("button", { name: /^Moje notatki/ }).click();
  await page.getByRole("textbox", { name: "Moje notatki" }).fill(MARK);
  await save(page, name);
}

async function save(page: Page, name: string) {
  await page.getByRole("button", { name: /^Zapisz( przepis)?$/ }).click();
  await expect(page.getByText("Przepis został zapisany.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
}

/** Opens the collected photographs in the form for new recipes, as after a failed reading. */
async function moveToForm(page: Page) {
  await page.evaluate(() => {
    const photos = localStorage.getItem("recipe-draft:photos")!;
    localStorage.setItem("recipe-draft:new", photos);
  });
  await page.goto("/dodaj/recznie?szkic");
  await expect(
    page.getByRole("heading", { level: 1, name: "Nowy przepis" }),
  ).toBeVisible();
}

/** A saved recipe with this many original photographs. The page of the recipe is open. */
async function addRecipe(page: Page, count: number) {
  const name = `Zeszyt ${word()}`;
  await page.goto("/dodaj/recznie");
  await page.getByRole("button", { name: /^Oryginalny przepis/ }).click();
  const photos = await makePhotos(page, count);
  await gallery(page).setInputFiles(photos);
  await expect(readyPages(page)).toHaveCount(count);
  await finishRecipe(page, name);
  return { name, photos };
}

test("several pages are chosen, put in order, replaced, turned in the form and saved", async ({
  page,
}) => {
  await page.goto("/dodaj");
  const [first, second, third, better] = await makePhotos(page, 4);
  // The gallery opens at once, and the chosen photographs are on the next page.
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /^Wybierz zdjęcia/ }).click();
  expect((await chooser).isMultiple()).toBe(true);
  await (await chooser).setFiles([first!, second!, third!]);
  await expect(
    page.getByRole("heading", { level: 1, name: "Zdjęcia przepisu" }),
  ).toBeVisible();
  await expect(readyPages(page)).toHaveCount(3);
  await expect(pages(page).locator("[data-page]")).toHaveText([
    "Strona 1 z 3",
    "Strona 2 z 3",
    "Strona 3 z 3",
  ]);
  expect(await problems(page)).toEqual([]);
  // Only what belongs to the gallery, and no turning or typing.
  await expect
    .poll(() => actions(page))
    .toEqual([
      "Zamień: Strona 1",
      "Usuń: Strona 1",
      "Zamień: Strona 2",
      "Usuń: Strona 2",
      "Zamień: Strona 3",
      "Usuń: Strona 3",
      "Wybierz kolejne zdjęcia",
    ]);
  const [a, b, c] = await order(page);

  await page.getByRole("button", { name: "Przenieś wyżej: Strona 3" }).click();
  expect(await order(page)).toEqual([a, c, b]);
  // The focus moves along, so that a second press moves the same page.
  await page.keyboard.press("Enter");
  expect(await order(page)).toEqual([c, a, b]);

  await page.getByRole("button", { name: "Usuń: Strona 2" }).click();
  expect(await order(page)).toEqual([c, b]);
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect.poll(() => order(page)).toEqual([c, a, b]);

  // Another photograph takes the place of the second page.
  await pages(page).nth(1).locator("input").setInputFiles(better!);
  await expect.poll(async () => (await order(page))[1]).not.toBe(a);
  await expect(readyPages(page)).toHaveCount(3);
  const chosen = await order(page);
  expect(chosen).toEqual([c, expect.any(String), b]);

  // The form of a recipe takes the same photographs, and can turn them.
  await moveToForm(page);
  expect(await order(page)).toEqual(chosen);
  const image = pages(page).first().locator("img");
  const upright = await image.getAttribute("src");
  await page.getByRole("button", { name: "Obróć: Strona 1" }).click();
  await expect(image).not.toHaveAttribute("src", upright!);
  await expect
    .poll(() =>
      image.evaluate(
        (image: HTMLImageElement) => image.naturalWidth > image.naturalHeight,
      ),
    )
    .toBe(true);
  await finishRecipe(page, `Zeszyt ${word()}`);

  const originals = region(page, "Oryginalny przepis");
  await expect(originals.getByRole("listitem")).toHaveCount(3);
  const saved = await originals
    .locator("img")
    .evaluateAll((images) =>
      images.map((image) => /photos\/([^/]+)/.exec((image as HTMLImageElement).src)?.[1]),
    );
  expect(saved).toEqual(chosen);
  expect(await problems(page)).toEqual([]);
});

test("the camera opens at once, and its photograph waits on the device until it is sent", async ({
  page,
}) => {
  await page.goto("/dodaj");
  const [photo] = await makePhotos(page, 1);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /^Zrób zdjęcie/ }).click();
  const field = (await chooser).element();
  expect(await field.getAttribute("capture")).toBe("environment");
  await (await chooser).setFiles(photo!);
  await expect(readyPages(page)).toHaveCount(1);
  const before = await order(page);
  const cameraOnly = [
    "Zrób ponownie: Strona 1",
    "Usuń: Strona 1",
    "Zrób kolejne zdjęcie",
  ];
  await expect.poll(() => actions(page)).toEqual(cameraOnly);
  await page.goto("/dodaj");
  await expect(
    page.getByText("Czekają tu zdjęcia, których jeszcze nie odczytano."),
  ).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await page.getByRole("link", { name: "Wróć do zdjęć" }).click();
  await expect(readyPages(page)).toHaveCount(1);
  expect(await order(page)).toEqual(before);
  await expect.poll(() => actions(page)).toEqual(cameraOnly);

  // A photograph that the API does not know any more is explained and taken out.
  await page.route("**/api/photos/renew", (route) =>
    route.fulfill({ json: { photos: [] } }),
  );
  await moveToForm(page);
  await expect(page.getByText("Niektórych zdjęć już nie ma")).toBeVisible();
  await expect(pages(page)).toHaveCount(0);
});

test("a photograph from an iPhone is converted, and its original stays as it was", async ({
  page,
}) => {
  await page.goto("/dodaj/zdjecia");
  await gallery(page).setInputFiles(IPHONE_PHOTO);
  await expect(readyPages(page)).toHaveCount(1);
  await expect
    .poll(() =>
      pages(page)
        .locator("img")
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Powiększ: Strona 1" }).last().click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Pobierz oryginał" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.heic$/);
  expect(readFileSync(await file.path())).toEqual(readFileSync(IPHONE_PHOTO));
});

test("a lost connection is survived, and a wrong file is explained", async ({ page }) => {
  await page.goto("/dodaj/zdjecia");
  const [photo] = await makePhotos(page, 1);
  await page.route("**/api/photos?*", (route) => route.abort());
  await gallery(page).setInputFiles(photo!);
  const item = pages(page).first();
  await expect(item.getByRole("progressbar")).toBeVisible();
  const retry = item.getByRole("button", { name: "Spróbuj ponownie" });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(item.getByRole("alert")).toContainText("Brak połączenia.");
  expect(await problems(page)).toEqual([]);
  // Nothing gets lost by going on too early.
  await page.getByRole("button", { name: "Odczytaj przepis" }).click();
  await expect(page.getByText("Nie wszystkie zdjęcia się dodały.")).toBeVisible();
  await page.unroute("**/api/photos?*");
  await retry.click();
  await expect(readyPages(page)).toHaveCount(1);
  await expect(page.getByText("Nie wszystkie zdjęcia się dodały.")).toBeHidden();

  await gallery(page).setInputFiles({
    name: "przepis.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("<html>To nie jest zdjęcie</html>"),
  });
  const wrong = pages(page).nth(1);
  await expect(wrong.getByRole("alert")).not.toBeEmpty();
  await expect(wrong.getByRole("button", { name: "Spróbuj ponownie" })).toBeHidden();
  await wrong.getByRole("button", { name: /^Usuń/ }).click();
  await expect(pages(page)).toHaveCount(1);
});

test("the original is looked at closely: buttons, fingers, pages and download", async ({
  page,
  isMobile,
}) => {
  const { photos } = await addRecipe(page, 2);
  await expect(region(page, "Oryginalny przepis")).not.toContainText("Strona");
  await region(page, "Oryginalny przepis")
    .getByRole("button", { name: "Strona 1" })
    .click();
  const viewer = page.getByRole("dialog");
  await expect(viewer.getByRole("heading", { name: "Strona 1 z 2" })).toBeVisible();
  const image = viewer.getByRole("img", { name: "Oryginał przepisu, strona 1" });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  expect(await problems(page)).toEqual([]);
  const { width, height } = (await viewer.boundingBox())!;
  expect({ width, height }).toEqual(
    await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      height: innerHeight,
    })),
  );

  const scale = () =>
    image.evaluate((image) => new DOMMatrix(getComputedStyle(image).transform).a);
  await viewer.getByRole("button", { name: "Powiększ" }).click();
  await viewer.getByRole("button", { name: "Powiększ" }).click();
  expect(await scale()).toBeCloseTo(2.25);
  await viewer.getByRole("button", { name: "Pomniejsz" }).click();
  await viewer.getByRole("button", { name: "Pomniejsz" }).click();
  expect(await scale()).toBeCloseTo(1);

  if (isMobile) {
    const box = (await viewer.locator("[data-photo-frame]").boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", apart: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints:
          type === "touchEnd"
            ? []
            : [
                { x: x - apart, y, id: 1 },
                { x: x + apart, y, id: 2 },
              ],
      });
    await touch("touchStart", 30);
    for (const apart of [45, 60, 75, 90]) await touch("touchMove", apart);
    await touch("touchEnd", 0);
    expect(await scale()).toBeCloseTo(3, 0);
    // The page itself has not been enlarged.
    expect(await page.evaluate(() => visualViewport!.scale)).toBeCloseTo(1, 1);
  }

  await viewer.getByRole("button", { name: "Następne" }).click();
  await expect(viewer.getByRole("heading", { name: "Strona 2 z 2" })).toBeVisible();
  await expect(viewer.getByRole("button", { name: "Następne" })).toBeDisabled();
  const download = page.waitForEvent("download");
  await viewer.getByRole("link", { name: "Pobierz oryginał" }).click();
  expect(readFileSync(await (await download).path())).toEqual(photos[1]!.buffer);
  await viewer.getByRole("button", { name: "Poprzednie" }).click();
  await expect(viewer.getByRole("heading", { name: "Strona 1 z 2" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
});

test("a dish photograph is looked at first, replaced and removed, and the original stays", async ({
  page,
}, { project }) => {
  const { name } = await addRecipe(page, 1);
  const address = page.url();
  const originals = region(page, "Oryginalny przepis").locator("img");
  const original = await originals.getAttribute("src");
  const dish = page.locator("article header img");
  await expect(dish).toHaveCount(0);

  const form = region(page, "Zdjęcie potrawy");
  const pick = form.locator("[data-photo-input=gallery]").first();
  const dialog = page.getByRole("dialog", { name: "Nowe zdjęcie potrawy" });
  const use = dialog.getByRole("button", { name: "Użyj tego zdjęcia" });
  const chosen = form.getByRole("img", { name: "Wybrane zdjęcie potrawy" });
  const [rejected, first, second] = await makePhotos(page, 3, {
    width: 1600,
    height: 1000,
  });

  await page.getByRole("link", { name: "Edytuj" }).click();
  await pick.setInputFiles(rejected!);
  await expect(dialog.getByRole("img", { name: "Nowe zdjęcie potrawy" })).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Nie używaj" }).click();
  await expect(chosen).toHaveCount(0);
  await pick.setInputFiles(first!);
  await expect(use).toBeEnabled();
  await use.click();
  await expect(chosen).toBeVisible();
  await save(page, name);
  await expect(dish).toBeVisible();
  const { width, height } = (await dish.boundingBox())!;
  expect(width / height).toBeCloseTo(project.name === "phone" ? 4 / 3 : 2.2, 1);
  const before = await dish.getAttribute("src");

  await page.goto(address);
  await page.getByRole("link", { name: "Edytuj" }).click();
  await pick.setInputFiles(second!);
  await expect(use).toBeEnabled();
  await use.click();
  await save(page, name);
  await expect(dish).not.toHaveAttribute("src", before!);
  expect(await originals.getAttribute("src")).toBe(original);
  await page.goto(`/?szukaj=${encodeURIComponent(name)}`);

  await page.goto(`${address}/popraw`);
  await form.getByRole("button", { name: "Usuń zdjęcie potrawy" }).click();
  await expect(chosen).toHaveCount(0);
  await save(page, name);
  await expect(dish).toHaveCount(0);
  expect(await originals.getAttribute("src")).toBe(original);
});

test("the original of a saved recipe can only be replaced and removed", async ({
  page,
  isMobile,
}) => {
  const { name } = await addRecipe(page, 2);
  await page.getByRole("link", { name: "Edytuj" }).click();
  await expect(readyPages(page)).toHaveCount(2);
  const form = page.locator("[id]", { has: pages(page) }).last();
  const names = () =>
    form
      .getByRole("button")
      .evaluateAll((buttons) =>
        buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent),
      );
  const replace = isMobile ? "Zrób ponownie" : "Zamień";
  const controls = (page: number) =>
    ["Powiększ", replace, "Usuń"].map((action) => `${action}: Strona ${page}`);
  expect(await names()).toEqual([...controls(1), ...controls(2)]);
  await expect(page.getByText("Jeśli przepis zajmuje kilka stron")).toBeHidden();
  expect(await problems(page)).toEqual([]);

  // A press on the photograph enlarges it.
  await page.getByRole("button", { name: "Powiększ: Strona 2" }).click();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Strona 2 z 2" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  const [first, second] = await order(page);
  const [better, another] = await makePhotos(page, 2);
  await pages(page).first().locator("input").setInputFiles(better!);
  await expect.poll(async () => (await order(page))[0]).not.toBe(first);
  await expect(readyPages(page)).toHaveCount(2);
  expect((await order(page))[1]).toBe(second);

  // Without any photograph, there is a way to add one again.
  await page.getByRole("button", { name: "Usuń: Strona 2" }).click();
  await page.getByRole("button", { name: "Usuń: Strona 1" }).click();
  await expect(pages(page)).toHaveCount(0);
  await gallery(page).setInputFiles(another!);
  await expect(readyPages(page)).toHaveCount(1);
  expect(await names()).toEqual(controls(1));
  const [added] = await order(page);
  await expect(page.getByRole("button", { name: "Zapisz", exact: true })).toBeVisible();
  await save(page, name);
  const saved = region(page, "Oryginalny przepis").locator("img");
  await expect(saved).toHaveCount(1);
  await expect(saved).toHaveAttribute("src", new RegExp(added!));
});

test("nobody else can open a photograph", async ({ page, browser }) => {
  await addRecipe(page, 1);
  const image = region(page, "Oryginalny przepis").locator("img");
  const src = (await image.getAttribute("src"))!;
  const answer = await page.request.get(src);
  expect(answer.status()).toBe(200);
  expect(answer.headers()["cache-control"]).toContain("private");
  const stranger = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  for (const path of [src, src.replace(/images\/.*/, "original")]) {
    const refused = await stranger.request.get(new URL(path, page.url()).href);
    expect(refused.status()).toBe(401);
  }
  await stranger.close();
});

test("everything fits on every screen, also with large text and dark colours", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The sizes are set here.");
  test.slow();
  const { name } = await addRecipe(page, 2);
  const address = page.url();
  const fits = async (where: string) => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, where).toBeLessThanOrEqual(0);
    expect(await problems(page), where).toEqual([]);
  };
  for (const look of ["light", "dark"] as const) {
    if (look === "dark") {
      await page.goto("/wiecej/wyglad");
      await page.getByRole("radio", { name: "Ciemny" }).check({ force: true });
      await page.getByRole("radio", { name: "Bardzo duża" }).check({ force: true });
    }
    for (const width of [320, 390, 768, 1280]) {
      const where = `${look} ${width}`;
      await page.setViewportSize({ width, height: width < 700 ? 740 : 900 });
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
      await region(page, "Oryginalny przepis")
        .getByRole("button", { name: "Strona 1" })
        .click();
      const frame = page.locator("[data-photo-frame]");
      await expect(frame).toBeVisible();
      await expect(page.getByRole("dialog").getByText("Wczytuję")).toBeHidden();
      await fits(`viewer ${where}`);
      expect((await frame.boundingBox())!.height, where).toBeGreaterThan(120);
      await page.goto(`${address}/popraw`);
      await expect(readyPages(page)).toHaveCount(2);
      await fits(`form ${where}`);
    }
  }
});
