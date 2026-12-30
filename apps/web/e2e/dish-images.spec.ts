import { randomInt, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { type MissingDishImages, missingDishImagesSchema } from "@przepisy/shared";
import type { Page } from "@playwright/test";
import { FAKE_OPENAI } from "../playwright.config";
import { authorize, expect, revoke, test } from "./fixtures";

/*
 * Generated photographs go through the real form, API, database and storage. Only OpenAI is
 * replaced, by apps/api/test/e2e-openai.ts, which paints plates in random colours. How the real
 * images look is judged with `pnpm evaluate:dish-images`, and not here.
 */
const MARK = "[e2e]";

const word = () =>
  [...randomUUID().replace(/\W/g, "")]
    .map((c) => String.fromCharCode(97 + (c.charCodeAt(0) % 26)))
    .join("");

/** One recipe, whose code tells the stand-in what to do with it. */
class TestRecipe {
  readonly name = `Placek ${word()}`;
  readonly code = randomInt(100_000, 1_000_000_000);
  private tell = (status: string) =>
    fetch(`${FAKE_OPENAI}/answers/${this.code}`, {
      method: "PUT",
      body: JSON.stringify({ status }),
    });
  /** The image is not finished until something else is told. */
  waits = () => this.tell("running");
  isRefused = () => this.tell("refused");
  isPainted = () => this.tell("painted");

  async fill(page: Page) {
    await page.getByRole("textbox", { name: "Nazwa przepisu" }).fill(this.name);
    await page
      .getByRole("textbox", { name: "Składnik 1", exact: true })
      .fill(`${word()} KOD-${this.code}`);
    await page.getByRole("textbox", { name: "Krok 1", exact: true }).fill("Upiec.");
    await page.getByRole("button", { name: /^Moje notatki/ }).click();
    await page.getByRole("textbox", { name: "Moje notatki" }).fill(MARK);
  }

  async save(page: Page) {
    await page.getByRole("button", { name: /^Zapisz( przepis)?$/ }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: this.name, exact: true }),
    ).toBeVisible();
  }
}

const generate = (page: Page) =>
  page.getByRole("button", { name: "Wygeneruj zdjęcie", exact: true });
const working = (page: Page) =>
  page.getByRole("dialog", { name: "Przygotowuję zdjęcie potrawy…" });
const ready = (page: Page) => page.getByRole("dialog", { name: "Nowe zdjęcie potrawy" });
const failed = (page: Page) =>
  page.getByRole("dialog", { name: "Nie udało się przygotować zdjęcia" });
const inDialog = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true });
const chosen = (page: Page) => page.getByRole("img", { name: "Wybrane zdjęcie potrawy" });
const onPage = (page: Page) => page.locator("article header img");
const PAINTING = { timeout: 20_000 };

/** Which photograph an image shows, told by its address. */
const idOf = async (image: ReturnType<typeof onPage>) =>
  /photos\/([^/]+)/.exec((await image.getAttribute("src"))!)![1];
const candidate = (page: Page) =>
  idOf(ready(page).getByRole("img", { name: "Nowe zdjęcie potrawy" }));

async function problems(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(({ effect }) => effect?.getTiming().iterations === Infinity),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

test("a photograph is generated only when asked for, looked at, and then saved", async ({
  page,
}, { project }) => {
  const starts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("dish-images")) {
      starts.push(request.url());
    }
  });
  const recipe = new TestRecipe();
  await recipe.waits();
  await page.goto("/dodaj/recznie");
  await generate(page).click();
  await expect(
    page.getByText("Najpierw wpisz nazwę przepisu i składniki."),
  ).toBeVisible();
  await recipe.fill(page);
  expect(starts).toEqual([]);

  // A second press of an impatient finger changes nothing.
  await generate(page).dblclick();
  await expect(working(page)).toBeVisible();
  await expect(page.getByText("To może chwilę potrwać.")).toBeVisible();
  await expect(inDialog(page, "Użyj tego zdjęcia")).toBeHidden();
  expect(await problems(page)).toEqual([]);
  expect(starts).toHaveLength(1);

  // It goes on while the page is closed.
  await page.reload();
  await page.getByRole("button", { name: /Wróć do przepisu/ }).click();
  await expect(working(page)).toBeVisible();
  await recipe.isPainted();
  await expect(ready(page)).toBeVisible(PAINTING);
  await expect(ready(page).getByRole("heading")).toBeFocused();
  await expect(inDialog(page, "Zachowaj poprzednie zdjęcie")).toBeHidden();
  expect(await problems(page)).toEqual([]);
  const id = await candidate(page);
  await expect(chosen(page)).toHaveCount(0);
  await inDialog(page, "Użyj tego zdjęcia").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await idOf(chosen(page))).toBe(id);

  await recipe.save(page);
  expect(await idOf(onPage(page))).toBe(id);
  const { width, height } = (await onPage(page).boundingBox())!;
  expect(width / height).toBeCloseTo(project.name === "phone" ? 4 / 3 : 2.2, 1);
  await expect(page.locator("main")).not.toContainText(/AI|wygenerowan/);
  await page.goto(`/?szukaj=${recipe.name}`);
  const card = page.getByRole("listitem").filter({ hasText: recipe.name });
  await expect(card.locator("img")).toBeVisible();
  await expect(card).not.toContainText(/AI|wygenerowan/);
  expect(starts.filter((url) => url.endsWith("/dish-images"))).toHaveLength(1);
});

test("the old photograph stays until a new one is accepted, and can be removed", async ({
  page,
}) => {
  const recipe = new TestRecipe();
  await page.goto("/dodaj/recznie");
  await recipe.fill(page);
  await generate(page).click();
  await expect(ready(page)).toBeVisible(PAINTING);
  await inDialog(page, "Użyj tego zdjęcia").click();
  const first = await idOf(chosen(page));
  await recipe.save(page);
  const address = page.url();

  // "Zachowaj poprzednie zdjęcie" and "Anuluj" leave the recipe as it is.
  await page.goto(`${address}/popraw`);
  for (const name of ["Zachowaj poprzednie zdjęcie", "Anuluj"]) {
    await generate(page).click();
    await expect(ready(page)).toBeVisible(PAINTING);
    expect(await candidate(page)).not.toBe(first);
    await inDialog(page, name).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await idOf(chosen(page))).toBe(first);
  }
  await page.reload();
  await expect(chosen(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Of two new ones, the better one can still be the first.
  await generate(page).click();
  await expect(ready(page)).toBeVisible(PAINTING);
  const second = await candidate(page);
  await inDialog(page, "Wygeneruj ponownie").click();
  await expect(working(page)).toBeVisible();
  await expect(ready(page)).toBeVisible(PAINTING);
  expect(await candidate(page)).not.toBe(second);
  await inDialog(page, "Zachowaj poprzednie zdjęcie").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await idOf(chosen(page))).toBe(second);

  // Accepted, but not saved: the recipe itself still has the first.
  const other = await page.context().newPage();
  await other.goto(address);
  expect(await idOf(onPage(other))).toBe(first);
  await other.close();
  await recipe.save(page);
  expect(await idOf(onPage(page))).toBe(second);

  await page.goto(`${address}/popraw`);
  await page.getByRole("button", { name: "Usuń zdjęcie potrawy" }).click();
  await expect(chosen(page)).toHaveCount(0);
  await recipe.save(page);
  await expect(onPage(page)).toHaveCount(0);
});

test("a failure is explained, tried again and cancelled", async ({ page }) => {
  const recipe = new TestRecipe();
  await recipe.isRefused();
  await page.goto("/dodaj/recznie");
  await recipe.fill(page);
  await generate(page).click();
  await expect(failed(page)).toBeVisible(PAINTING);
  await expect(failed(page).getByRole("alert").first()).toContainText(
    "Z tego przepisu nie udało się przygotować zdjęcia.",
  );
  expect(await problems(page)).toEqual([]);

  await recipe.waits();
  await inDialog(page, "Spróbuj ponownie").click();
  await expect(working(page)).toBeVisible();
  await inDialog(page, "Anuluj").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(chosen(page)).toHaveCount(0);

  // Without a connection nothing starts, and the form stays as it was.
  await page.route("**/api/dish-images", (route) => route.abort());
  await generate(page).click();
  await expect(failed(page)).toContainText("Brak połączenia.");
  await inDialog(page, "Anuluj").click();
  await page.unroute("**/api/dish-images");
  await recipe.isPainted();
  await generate(page).click();
  await expect(ready(page)).toBeVisible(PAINTING);
  await inDialog(page, "Użyj tego zdjęcia").click();
  await recipe.save(page);
  await expect(onPage(page)).toBeVisible();
});

test("the preview fits on every screen, also with large text and dark colours", async ({
  browser,
  isMobile,
}) => {
  test.skip(isMobile, "The sizes are set here.");
  test.slow();
  // The tests above have used up most of what one device may ask for in a minute.
  const device = "dish images";
  const context = await browser.newContext({
    storageState: await authorize(browser, device),
  });
  const page = await context.newPage();
  const recipe = new TestRecipe();
  await page.goto("/dodaj/recznie");
  await recipe.fill(page);
  await generate(page).click();
  await expect(ready(page)).toBeVisible(PAINTING);
  await inDialog(page, "Użyj tego zdjęcia").click();
  await recipe.save(page);
  const form = `${page.url()}/popraw`;
  await page.goto(form);
  await generate(page).click();
  await expect(ready(page)).toBeVisible(PAINTING);
  for (const look of ["light", "dark"] as const) {
    if (look === "dark") {
      await page.goto("/wiecej/wyglad");
      await page.getByRole("radio", { name: "Ciemny" }).check({ force: true });
      await page.getByRole("radio", { name: "Bardzo duża" }).check({ force: true });
    }
    for (const width of [320, 390, 768, 1280]) {
      const where = `${look} ${width}`;
      await page.setViewportSize({ width, height: width < 700 ? 740 : 900 });
      // The image without a decision is offered again each time.
      await page.goto(form);
      await expect(ready(page), where).toBeVisible();
      const overflow = await ready(page).evaluate((dialog) => {
        const content = dialog.querySelector("[data-dialog-content]")!;
        return content.scrollWidth - content.clientWidth;
      });
      expect(overflow, where).toBeLessThanOrEqual(0);
      expect(await problems(page), where).toEqual([]);
    }
  }
  await context.close();
  revoke(device);
});

test("the photograph and the row below it fit on every phone, also with large text", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Only a touch screen offers the camera.");
  const section = page.getByRole("region", { name: "Zdjęcie potrawy" });
  const row = section.getByRole("button").filter({ hasText: /./ });
  const bin = section.getByRole("button", { name: "Usuń zdjęcie potrawy" });

  async function fits(where: string) {
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(row, where).toHaveText(["Zrób", "Wybierz", "Wygeneruj"]);
      const boxes = await row.evaluateAll((all) =>
        all.map((button) => {
          const { top, right } = button.getBoundingClientRect();
          const word = button.querySelector("span")!.getBoundingClientRect();
          return {
            top,
            right,
            isCut: word.right > right || button.scrollWidth > button.clientWidth,
          };
        }),
      );
      const at = `${where} ${width}`;
      expect(new Set(boxes.map(({ top }) => top)).size, at).toBe(1);
      expect(boxes.filter(({ isCut }) => isCut).length, at).toBe(0);
      expect(boxes[2]!.right, at).toBeLessThanOrEqual(width - 16);
      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(pageWidth, at).toBeLessThanOrEqual(width);
      if (await bin.isVisible()) {
        const photo = (await chosen(page).boundingBox())!;
        const button = (await bin.boundingBox())!;
        expect(photo.x + photo.width, at).toBeLessThanOrEqual(width - 16);
        // In the upper right corner of the photograph.
        expect(button.y - photo.y, at).toBeLessThan(20);
        expect(photo.x + photo.width - button.x - button.width, at).toBeLessThan(20);
      }
    }
  }

  for (const size of ["Standardowa", "Bardzo duża"]) {
    await page.goto("/wiecej/wyglad");
    await page.getByRole("radio", { name: size }).check({ force: true });
    await page.goto("/dodaj/recznie");
    await fits(size);

    const picture = await page.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), {
        width: 1200,
        height: 900,
      });
      const context = canvas.getContext("2d")!;
      context.fillStyle = "peru";
      context.fillRect(0, 0, 1200, 900);
      return canvas.toDataURL("image/jpeg").split(",")[1]!;
    });
    await section
      .locator("[data-photo-input=gallery]")
      .first()
      .setInputFiles({
        name: "placek.jpg",
        mimeType: "image/jpeg",
        buffer: Buffer.from(picture, "base64"),
      });
    await inDialog(page, "Użyj tego zdjęcia").click();
    await expect(chosen(page)).toBeVisible();
    await fits(`${size}, with a photograph`);
    expect(await problems(page)).toEqual([]);

    await bin.click();
    await expect(chosen(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Cofnij" }).click();
    await expect(chosen(page)).toBeVisible();
    await bin.click();
    await expect(chosen(page)).toHaveCount(0);
  }
});

/*
 * A real run would put photographs into the recipes of all other tests. So the answers of the API
 * are written here, and apps/api/test/integration/dish-images.test.ts tests the runs themselves.
 */
test("photographs for all recipes without one are asked for, watched and stopped", async ({
  page,
}) => {
  const real = await page.request.get("/api/dish-images/missing");
  missingDishImagesSchema.parse(await real.json());

  const started: string[] = [];
  let state: MissingDishImages = { missing: 52, run: null };
  const run = (change: Partial<NonNullable<MissingDishImages["run"]>>) => {
    state = {
      missing: 52 - (change.added ?? 0),
      run: {
        id: started[0]!,
        added: 0,
        failed: 0,
        waiting: 0,
        errorCode: null,
        ...change,
      },
    };
  };
  let isLost = true;
  await page.route("**/api/dish-images/missing**", async (route) => {
    const request = route.request();
    if (request.url().endsWith("/stop")) run({ added: 5, failed: 1, waiting: 1 });
    else if (request.method() === "POST") {
      started.push((request.postDataJSON() as { id: string }).id);
      // The first answer never arrives.
      if (isLost) {
        isLost = false;
        return route.abort();
      }
      run({ waiting: 52 });
    }
    return route.fulfill({ json: state });
  });

  await page.goto("/wiecej");
  await page.getByRole("link", { name: "Brakujące zdjęcia" }).click();
  await expect(page.getByText("Bez zdjęcia potrawy: 52 przepisy.")).toBeVisible();
  const begin = page.getByRole("button", { name: "Wygeneruj brakujące zdjęcia" });
  const question = page.getByRole("alertdialog", { name: "Wygenerować 52 zdjęcia?" });
  await begin.click();
  await expect(question).toContainText("Każde zdjęcie jest płatne.");
  await expect(question).toContainText("około 18 minut");
  expect(await problems(page)).toEqual([]);
  await question.getByRole("button", { name: "Anuluj" }).click();
  await expect(question).toBeHidden();
  expect(started).toEqual([]);

  await begin.click();
  const yes = question.getByRole("button", { name: "Wygeneruj", exact: true });
  await yes.click();
  await expect(question.getByRole("alert")).toContainText("Brak połączenia.");
  await yes.click();
  const progress = page.getByRole("progressbar");
  await expect(progress).toHaveAccessibleName("Przygotowuję zdjęcia: gotowe 0 z 52.");
  // The same number, so the API would have noticed if the first request had arrived.
  expect(started).toHaveLength(2);
  expect(new Set(started).size).toBe(1);

  run({ added: 5, waiting: 47 });
  await expect(progress).toHaveAccessibleName("Przygotowuję zdjęcia: gotowe 5 z 52.");
  await page.reload();
  await expect(progress).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await page.getByRole("button", { name: "Przerwij" }).click();
  await expect(page.getByText("Kończę jeszcze ostatnie zdjęcie…")).toBeVisible();
  run({ added: 6, failed: 1, errorCode: "REFUSED" });
  await expect(page.getByText("Dodane do przepisów: 6 zdjęć.")).toBeVisible();
  await expect(page.getByText(/Nie udało się: 1 zdjęcie\./)).toBeVisible();
  await expect(page.getByText("Bez zdjęcia potrawy: 46 przepisów.")).toBeVisible();
  await expect(begin).toBeVisible();

  state = { missing: 0, run: null };
  await page.reload();
  await expect(page.getByText("Każdy przepis ma już zdjęcie potrawy.")).toBeVisible();
  await expect(begin).toBeHidden();
});

test("the page for missing photographs fits, also with large text and dark colours", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The sizes are set here.");
  const id = randomUUID();
  let state: MissingDishImages = { missing: 52, run: null };
  await page.route("**/api/dish-images/missing", (route) =>
    route.fulfill({ json: state }),
  );
  await page.goto("/wiecej/wyglad");
  await page.getByRole("radio", { name: "Ciemny" }).check({ force: true });
  await page.getByRole("radio", { name: "Bardzo duża" }).check({ force: true });
  for (const waiting of [0, 40]) {
    if (waiting) {
      state = {
        missing: 45,
        run: { id, added: 7, failed: 5, waiting, errorCode: "REFUSED" },
      };
    }
    for (const width of [320, 768]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/wiecej/zdjecia");
      if (!waiting) {
        await page.getByRole("button", { name: "Wygeneruj brakujące zdjęcia" }).click();
        const dialog = page.getByRole("alertdialog");
        await expect(dialog).toBeVisible();
        const content = dialog.locator("[data-dialog-content]");
        expect(await content.evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
      } else await expect(page.getByRole("progressbar")).toBeVisible();
      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(pageWidth, `${waiting} ${width}`).toBeLessThanOrEqual(width);
      expect(await problems(page), `${waiting} ${width}`).toEqual([]);
    }
  }
});
