import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// The database can also hold other recipes of a developer, so these tests look for the
// example recipes by name and do not count on being alone.

const cards = (page: Page) =>
  page.getByRole("list", { name: "Przepisy" }).locator("article");
const recipe = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });
const search = (page: Page) => page.getByRole("combobox");

async function openBook(page: Page, path = "/") {
  await page.goto(path);
  await expect(cards(page).first()).toBeVisible();
}

async function answerList(page: Page, recipes: object[]) {
  await page.route("**/api/recipes?*", (route) =>
    route.fulfill({ json: { recipes, total: recipes.length } }),
  );
}

async function problems(page: Page) {
  // While the navigation or a sheet changes, its colours are not the final ones.
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

test("the first page shows the recipes at once", async ({ page }) => {
  await openBook(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  await expect(
    page.getByRole("heading", { level: 1, name: "Witaj Mario!" }),
  ).toBeVisible();
  await expect(page.getByText("Co dzisiaj pieczemy?")).toBeVisible();
  await expect(search(page)).toHaveAttribute(
    "placeholder",
    "Szukaj przepisu lub składnika",
  );
  await expect(cards(page)).toHaveCount(24);
  expect(await problems(page)).toEqual([]);
});

test("on an iPhone, the navigation is low but clear of the home indicator", async ({
  page,
}) => {
  await openBook(page);
  const below = () =>
    page
      .getByRole("navigation", { name: "Główna nawigacja" })
      .evaluate((navigation) => innerHeight - navigation.getBoundingClientRect().bottom);
  expect(await below()).toBeCloseTo(12, 0);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: 59, bottom: 34 },
  });
  await expect.poll(below).toBeCloseTo(18, 0);
});

test("the way back leads to the same search, filter and place", async ({ page }) => {
  await openBook(page);
  await page.getByRole("button", { name: "Sortowanie: Ostatnio dodane" }).click();
  const sheet = page.getByRole("dialog", { name: "Sortowanie" });
  await expect(sheet.getByRole("radio")).toHaveCount(4);
  await expect(sheet.getByRole("radio", { name: "Ostatnio dodane" })).toBeChecked();
  await sheet.getByText("Alfabetycznie Z–A").click();
  await sheet.getByText("Alfabetycznie A–Z").click();
  await page.getByRole("button", { name: "Zamknij" }).click();

  const more = page.getByRole("button", { name: "Pokaż więcej" });
  await more.click();
  await expect(cards(page).nth(24)).toBeVisible();
  const count = await cards(page).count();
  const card = cards(page).nth(26);
  await card.scrollIntoViewIfNeeded();
  const name = await card.getByRole("link").innerText();
  const place = await page.evaluate(() => window.scrollY);
  expect(place).toBeGreaterThan(1000);

  // Anywhere on the card, for example on the picture.
  await card.click({ position: { x: 60, y: 60 } });
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page).toHaveURL(/\/przepisy\/[0-9a-f-]{36}$/);
  const back = page.getByRole("button", { name: "Wstecz" });
  await expect(back, "the start of the page is visible").toBeInViewport({ ratio: 1 });
  await back.click();

  await expect(page).toHaveURL("/");
  await expect(cards(page)).toHaveCount(count);
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - place))
    .toBeLessThan(5);

  // The order is remembered on the device.
  const first = await cards(page).first().getByRole("link").innerText();
  await page.reload();
  await expect(cards(page).first().getByRole("link")).toHaveText(first);
  await page.getByRole("button", { name: "Sortowanie: Alfabetycznie A–Z" }).click();
  await expect(page.getByRole("radio", { name: "Alfabetycznie A–Z" })).toBeChecked();
});

test("a recipe opened directly leads back to the collection", async ({ page }) => {
  await openBook(page);
  const address = await cards(page).first().getByRole("link").getAttribute("href");
  await page.goto("about:blank");
  await page.goto(address!);
  await page.getByRole("button", { name: "Wstecz" }).click();
  await expect(page).toHaveURL("/");
  await expect(cards(page).first()).toBeVisible();
});

test("search finds names and ingredients, and can be undone", async ({ page }) => {
  await openBook(page);
  await search(page).fill("zurek");
  await expect(recipe(page, "Żurek na domowym zakwasie")).toBeVisible();
  await expect(recipe(page, "Bigos")).toBeHidden();
  await expect(page).toHaveURL("/?szukaj=zurek");
  await expect(page.locator("main").getByText(/^Znaleziono: \d+ przepis/)).toBeVisible();

  await search(page).fill("rodzynek 1 kg twarogu");
  await expect(recipe(page, "Sernik z rodzynkami")).toBeVisible();
  await page.reload();
  await expect(search(page)).toHaveValue("rodzynek 1 kg twarogu");
  await expect(recipe(page, "Sernik z rodzynkami")).toBeVisible();

  await search(page).fill("qqqq");
  await expect(
    page.getByRole("heading", { name: "Nie znaleziono przepisów." }),
  ).toBeVisible();
  await expect(page.getByText("Spróbuj wpisać inną nazwę lub składnik.")).toBeVisible();
  expect(await problems(page)).toEqual([]);
  // The one in the field has the same name and does the same.
  await page.getByRole("button", { name: "Wyczyść wyszukiwanie" }).last().click();
  await expect(search(page)).toHaveValue("");
  await expect(cards(page)).toHaveCount(24);
  await expect(page).toHaveURL("/");
});

test("filters narrow the list and stay visible in the button", async ({ page }) => {
  await openBook(page);
  await page.getByRole("button", { name: "Filtry" }).click();
  const sheet = page.getByRole("dialog", { name: "Filtry" });
  await sheet.getByRole("button", { name: "Dania rybne" }).click();
  await sheet.getByRole("button", { name: /^Pokaż \d+ przepis/ }).click();
  await expect(page.getByRole("button", { name: "Filtry (1)" })).toBeVisible();
  await expect(recipe(page, "Ryba po grecku")).toBeVisible();
  await expect(recipe(page, "Bigos")).toBeHidden();

  // The first destination always leads to the whole collection.
  await page.getByRole("navigation").getByRole("link", { name: "Przepisy" }).click();
  await expect(page.getByRole("button", { name: "Filtry", exact: true })).toBeVisible();
  await expect(cards(page)).toHaveCount(24);
});

test("the row of categories shows one category at a time, also without swiping", async ({
  page,
}) => {
  await openBook(page);
  const row = page.getByRole("list", { name: "Kategorie" });
  const chip = (name: string) => row.getByRole("button", { name, exact: true });
  await expect(chip("Wszystkie")).toHaveAttribute("aria-pressed", "true");
  await expect(chip("Kolacje")).not.toBeInViewport();
  const more = page.getByRole("button", { name: "Pokaż kolejne kategorie" });
  const first = page.getByRole("button", { name: "Pokaż pierwsze kategorie" });
  // The last category can be in view a few pixels before the end of the row.
  await expect(async () => {
    if (await more.isVisible()) await more.click();
    await expect(first).toBeVisible({ timeout: 700 });
  }).toPass({ intervals: [100] });
  await expect(chip("Kolacje")).toBeInViewport({ ratio: 1 });
  await first.click();
  await chip("Zupy").click();
  await expect(chip("Zupy")).toHaveAttribute("aria-pressed", "true");
  await expect(chip("Wszystkie")).toHaveAttribute("aria-pressed", "false");
  await expect(recipe(page, "Żurek na domowym zakwasie")).toBeVisible();
  await expect(recipe(page, "Bigos")).toBeHidden();
  await expect(page.getByRole("button", { name: "Filtry (1)" })).toBeVisible();
  await chip("Wszystkie").click();
  await expect(cards(page)).toHaveCount(24);
});

test("the keyboard brings every category into view", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem("text-size", "extra-large"));
  await page.goto("/");
  const chips = page.getByRole("list", { name: "Kategorie" }).getByRole("button");
  await expect(chips.nth(1)).toBeVisible();
  await chips.first().focus();
  for (const chip of (await chips.all()).slice(1)) {
    await page.keyboard.press("Tab");
    await expect(chip).toBeFocused();
    // At this size, the longest names are wider than the row and fill all of it.
    await expect
      .poll(() =>
        chip.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const row = element.closest("ul")!.getBoundingClientRect();
          const seen = Math.min(box.right, row.right) - Math.max(box.left, row.left);
          return seen / Math.min(box.width, row.width);
        }),
      )
      .toBeGreaterThan(0.75);
  }
});

test("a favourite is saved, listed and can be brought back", async ({
  page,
  isMobile,
}, info) => {
  // The projects share one database.
  const name = info.project.name === "phone" ? "Mizeria" : "Krupnik";
  const heart = (label: string) =>
    page.getByRole("button", { name: `${label}: ${name}` });
  await openBook(page, `/?szukaj=${name}`);
  if (await heart("Ulubiony").isVisible()) await heart("Ulubiony").click();
  const saved = page.waitForResponse((response) => response.request().method() === "PUT");
  await heart("Do ulubionych").click();
  await expect(heart("Ulubiony")).toBeVisible();
  expect((await saved).ok()).toBe(true);
  await expect(page).toHaveURL(/szukaj/);

  await page.getByRole("navigation").getByRole("link", { name: "Ulubione" }).click();
  // The first page shows the same recipe until the other page is there.
  await expect(
    page.getByRole("heading", { level: 1, name: "Ulubione przepisy" }),
  ).toBeVisible();
  await expect(recipe(page, name)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Aa/ })).toBeVisible();
  if (isMobile) {
    // One wide card in a row, as on the first page.
    const list = (await page.getByRole("list", { name: "Przepisy" }).boundingBox())!;
    const card = (await page.getByRole("article").first().boundingBox())!;
    expect(card.width).toBeCloseTo(list.width, 0);
  }
  await page.reload();
  await heart("Ulubiony").click();
  await expect(recipe(page, name)).toBeHidden();
  const undo = page.getByRole("button", { name: "Cofnij" });
  // The notification does not cover the navigation.
  const bar = (await page.getByRole("navigation").boundingBox())!;
  const toast = (await undo.boundingBox())!;
  expect(toast.y + toast.height).toBeLessThanOrEqual(bar.y);
  await undo.click();
  await expect(recipe(page, name)).toBeVisible();
  await heart("Ulubiony").click();
  await expect(recipe(page, name)).toBeHidden();
});

test("an empty book invites to add the first recipe", async ({ page }) => {
  await answerList(page, []);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Tu będą Twoje przepisy" }),
  ).toBeVisible();
  await expect(
    page.getByText("Dodaj pierwszy przepis ręcznie lub zrób zdjęcie przepisu z zeszytu."),
  ).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await page.getByRole("link", { name: "Dodaj pierwszy przepis" }).click();
  await expect(page).toHaveURL("/dodaj");
  await expect(page.getByRole("link", { name: "Wpisz ręcznie" })).toBeVisible();
});

test("a photograph fills the picture of the card", async ({ page }) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="90"><rect width="30" height="90" fill="#c8452b"/></svg>`;
  const id = "0198f1f4-0000-7000-8000-000000000001";
  await page.route("**/api/photos/**", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: svg }),
  );
  await answerList(page, [
    {
      id,
      name: "Barszcz",
      isFavourite: true,
      categories: ["Zupy"],
      dishPhoto: {
        id,
        role: "DISH",
        rotation: 0,
        images: [{ url: `/photos/${id}/images/${id}`, width: 30, height: 90 }],
        originalUrl: `/photos/${id}/original`,
      },
    },
  ]);
  await openBook(page);
  const { width, height } = (await cards(page).locator("img").boundingBox())!;
  expect(width / height).toBeCloseTo(16 / 9, 1);
});

test("a lost connection is explained in Polish and can be retried", async ({ page }) => {
  // This device has no copy of the recipes yet, which would be shown instead.
  await page.route("**/api/offline-copy", (route) => route.abort());
  await page.route("**/api/recipes?*", (route) => route.abort());
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Spróbuj ponownie" });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("main").getByRole("alert")).toContainText("Brak połączenia.");
  expect(await problems(page)).toEqual([]);
  await page.unroute("**/api/recipes?*");
  await retry.click();
  await expect(cards(page).first()).toBeVisible();
});

test("every destination opens and is marked in the navigation", async ({ page }) => {
  await openBook(page);
  const navigation = page.getByRole("navigation", { name: "Główna nawigacja" });
  const current = navigation.locator("[aria-current]");
  await expect(navigation.getByRole("link")).toHaveText([
    "Przepisy",
    "Ulubione",
    "Dodaj",
    "Więcej",
  ]);
  for (const [name, heading, pageTitle] of [
    ["Ulubione", "Ulubione przepisy", "Ulubione"],
    ["Dodaj", "Dodaj przepis", "Dodaj przepis"],
    ["Więcej", "Więcej", "Więcej"],
  ] as const) {
    await navigation.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page).toHaveTitle(`${pageTitle} – Przepisy Marysi`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    // The title lies in one row with "Wstecz" and "Aa".
    const [back, title, appearance] = await Promise.all(
      [
        page.getByRole("button", { name: "Wstecz" }),
        page.getByRole("heading", { level: 1 }),
        page.getByRole("button", { name: /^Aa/ }),
      ].map(async (part) => (await part.boundingBox())!),
    );
    expect(back!.x + back!.width).toBeLessThanOrEqual(title!.x);
    expect(title!.x + title!.width).toBeLessThanOrEqual(appearance!.x);
    expect(title!.height).toBeLessThan(back!.height);
    await expect(current).toHaveText([name]);
    expect(await problems(page)).toEqual([]);
  }
  for (const name of [
    "Kategorie",
    "Tagi",
    "Wygląd i wielkość tekstu",
    "Kosz",
    "Kopia zapasowa",
  ]) {
    await page.locator("main").getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(current).toHaveText(["Więcej"]);
    await page.getByRole("button", { name: "Wstecz" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Więcej" })).toBeVisible();
  }
});

test("the search button on the favourites page leads to the search field", async ({
  page,
}) => {
  await page.goto("/ulubione");
  await page.getByRole("link", { name: /^Szukaj/ }).click();
  await expect(search(page)).toBeFocused();
});

test("text size changes from the header, and the appearance in Więcej", async ({
  page,
}) => {
  await openBook(page);
  const html = page.locator("html");
  await page.getByRole("button", { name: /^Aa/ }).click();
  await page.getByRole("dialog").getByText("Bardzo duża").click();
  await expect(html).toHaveAttribute("data-text-size", "extra-large");
  await page.getByRole("button", { name: "Zamknij" }).click();

  await page.goto("/wiecej/wyglad");
  await page.getByText("Skandynawski błękit").click();
  await expect(html).toHaveAttribute("data-palette", "nordic");
  await page.getByText("Ciemny", { exact: true }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-palette", "nordic");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).toHaveAttribute("data-text-size", "extra-large");
});

for (const [colours, appearance] of [
  ["sage", "light"],
  ["sage", "dark"],
  ["nordic", "light"],
  ["nordic", "dark"],
  ["mono", "light"],
  ["mono", "dark"],
] as const) {
  // The colours do not change any size, so the other themes are checked with one text size.
  for (const textSize of colours === "mono"
    ? ["standard", "large", "extra-large"]
    : ["standard"]) {
    test(`${colours}, ${appearance}, ${textSize} text: fits every width and is accessible`, async ({
      page,
    }, { project }) => {
      test.skip(project.name === "phone", "This test sets the widths itself.");
      await page.addInitScript(
        ([colours, appearance, textSize]) => {
          localStorage.setItem("colour-theme", colours!);
          localStorage.setItem("appearance", appearance!);
          localStorage.setItem("text-size", textSize!);
        },
        [colours, appearance, textSize],
      );
      await openBook(page);
      for (const [width, columns] of [
        [320, [1]],
        [390, [1]],
        [768, [2, 3]],
        [1024, [3, 4]],
        [1440, [3, 4]],
      ] as const) {
        await page.setViewportSize({ width, height: 900 });
        const found = await page.evaluate(() => {
          const targets = [
            ...document.querySelectorAll("header a, button, nav a, input"),
          ];
          const texts = [...document.querySelectorAll("nav a, h1, h2")];
          const grid = document.querySelector("main ul:has(article)")!;
          const label = document.querySelector("nav [aria-current] [data-label]")!;
          return {
            columns: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            cut: texts
              .filter(
                (text) => text.scrollWidth > text.clientWidth + 1 && text.clientWidth,
              )
              .map((text) => text.textContent),
            small: targets
              .filter((target) => {
                const { width, height } = target.getBoundingClientRect();
                return width > 0 && (width < 48 || height < 48);
              })
              .map((target) => target.textContent),
            label: parseFloat(getComputedStyle(label).fontSize),
          };
        });
        expect(found, `at ${width}px`).toMatchObject({ overflow: 0, cut: [], small: [] });
        expect(found.label).toBeGreaterThanOrEqual(14);
        // At the largest text, a small computer has the room of a tablet.
        const allowed: readonly number[] =
          width === 1024 && textSize !== "standard" ? [2, 3] : columns;
        expect(allowed, `columns at ${width}px`).toContain(found.columns);
      }
      expect(await problems(page)).toEqual([]);
    });
  }
}
