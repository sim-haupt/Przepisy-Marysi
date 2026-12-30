import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

async function openPreview(
  page: Page,
  appearance = "light",
  textSize = "standard",
  colours = "mono",
) {
  await page.addInitScript(
    ([appearance, textSize, colours]) => {
      // Only at first, so that a test can change the settings and reload.
      if (localStorage.length > 0) return;
      localStorage.setItem("appearance", appearance!);
      localStorage.setItem("text-size", textSize!);
      localStorage.setItem("colour-theme", colours!);
    },
    [appearance, textSize, colours],
  );
  await page.goto("/design-system");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
}

async function problems(page: Page) {
  // While something fades in, its colours are not the final ones.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((animation) => animation.effect?.getComputedTiming().endTime === Infinity),
  );
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

for (const appearance of ["light", "dark"]) {
  for (const textSize of ["standard", "large", "extra-large"]) {
    test(`${appearance}, ${textSize} text: accessible, fits and easy to press`, async ({
      page,
    }) => {
      await openPreview(page, appearance, textSize);
      for (const width of [320, 390, 820]) {
        await page.setViewportSize({ width, height: 900 });
        const { overflow, small } = await page.evaluate(() => {
          const targets = document.querySelectorAll(
            "main button, main label:has(input), main select, main textarea, main a, main input:not([type=checkbox], [type=radio])",
          );
          return {
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            small: [...targets]
              // The link of a recipe card covers the whole card.
              .map((target) => target.closest("article a")?.closest("article") ?? target)
              .filter((target) => {
                const { width, height } = target.getBoundingClientRect();
                return width > 0 && (width < 48 || height < 48);
              })
              .map((target) => target.textContent),
          };
        });
        expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(0);
        expect(small, `small targets at ${width}px`).toEqual([]);
      }
      expect(await problems(page)).toEqual([]);
    });
  }
}

for (const appearance of ["light", "dark"]) {
  test(`the blue theme, ${appearance}: accessible`, async ({ page }) => {
    await openPreview(page, appearance, "standard", "nordic");
    await expect(page.locator("html")).toHaveAttribute("data-palette", "nordic");
    expect(await problems(page)).toEqual([]);
  });
}

test("the settings change the whole page and are remembered", async ({ page }) => {
  await openPreview(page);
  const html = page.locator("html");
  const sizes = () =>
    page.evaluate(() =>
      ["main p", "main button", "main input[type=search]", "main label", "h1"].map(
        (selector) =>
          parseFloat(getComputedStyle(document.querySelector(selector)!).fontSize),
      ),
    );
  const before = await sizes();

  await page.getByText("Ciemny", { exact: true }).click();
  await page.getByText("Bardzo duża", { exact: true }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  const after = await sizes();
  after.forEach((size, index) => expect(size / before[index]!).toBeCloseTo(1.4, 1));

  await page.getByRole("button", { name: "Nowa etykieta" }).click();
  await expect(page.getByRole("dialog").getByRole("textbox")).toHaveCSS(
    "font-size",
    "23.8px",
  );

  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).toHaveAttribute("data-text-size", "extra-large");
  await expect(page.getByRole("radio", { name: "Bardzo duża" })).toBeChecked();
});

test("'Jak w telefonie' follows the device while the page is open", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openPreview(page, "system");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("a dialog keeps the focus inside and gives it back", async ({ page }) => {
  await openPreview(page);
  const trigger = page.getByRole("button", { name: "Nowa etykieta" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Nowa etykieta" });
  await expect(dialog.getByRole("heading")).toBeFocused();
  expect(await problems(page)).toEqual([]);

  for (let press = 0; press < 8; press += 1) {
    await page.keyboard.press("Tab");
    // The browser's own bar may take a turn. The page behind never does.
    const isOutside = await page.evaluate(
      () =>
        document.activeElement !== document.body &&
        !document.activeElement?.closest("dialog"),
    );
    expect(isOutside).toBe(false);
  }

  // A press beside a dialog must not lose what was typed in it.
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("a bottom sheet closes with a press beside it", async ({ page }) => {
  await openPreview(page);
  await page.getByRole("button", { name: "Ustaw wygląd" }).click();
  const sheet = page.getByRole("dialog", { name: "Wygląd i wielkość tekstu" });
  await expect(sheet).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await sheet.getByText("Duża", { exact: true }).click();
  await expect(sheet).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(sheet).toBeHidden();
});

for (const [width, height, textSize] of [
  [390, 740, "standard"],
  [320, 640, "extra-large"],
  [740, 360, "standard"],
  [820, 600, "large"],
] as const) {
  test(`the title and the close button of a sheet stay in sight, ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openPreview(page, "dark", textSize);
    await page.getByRole("button", { name: "Ustaw wygląd" }).click();
    const sheet = page.getByRole("dialog", { name: "Wygląd i wielkość tekstu" });
    const title = sheet.getByRole("heading", { name: "Wygląd i wielkość tekstu" });
    const closeButton = sheet.getByRole("button", { name: "Zamknij" });
    expect(await problems(page)).toEqual([]);
    const before = [await title.boundingBox(), await closeButton.boundingBox()];

    const last = sheet.getByText("Bardzo duża");
    await expect(last).not.toBeInViewport({ ratio: 1 });
    await sheet.getByRole("radio").first().hover({ force: true });
    await page.mouse.wheel(0, 5000);
    await expect(last).toBeInViewport({ ratio: 1 });
    expect([await title.boundingBox(), await closeButton.boundingBox()]).toEqual(before);
    await expect(title).toBeInViewport({ ratio: 1 });

    await closeButton.click();
    await expect(sheet).toBeHidden();
  });
}

test("a confirmation starts on the safe button and its result can be undone", async ({
  page,
}) => {
  await openPreview(page);
  await page.getByRole("button", { name: "Usuń szarlotkę" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toHaveAccessibleDescription(/Przez 30 dni/);
  await expect(dialog.getByRole("button", { name: "Zostaw przepis" })).toBeFocused();
  expect(await problems(page)).toEqual([]);

  await dialog.getByRole("button", { name: "Przenieś do kosza" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Szarlotka babci jest w koszu.")).toBeVisible();
  expect(await problems(page)).toEqual([]);
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(page.getByText("Przepis przywrócony.")).toBeVisible();
});

test("the keyboard shows where it is, also on a recipe card", async ({ page }) => {
  await openPreview(page);
  await page.getByRole("radio", { name: "Standardowa" }).focus();
  await page.keyboard.press("Tab");
  const card = page.getByRole("link", { name: "Sernik wiedeński" }).first();
  await expect(card).toBeFocused();
  const outline = await card.evaluate(
    (link) => getComputedStyle(link, "::after").outlineWidth,
  );
  expect(outline).toBe("3px");
});

test("nothing moves when the device asks for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openPreview(page);
  await page.getByRole("button", { name: "Ustaw wygląd" }).click();
  const running = await page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((animation) => Number(animation.effect?.getTiming().duration) > 1).length,
  );
  expect(running).toBe(0);
});

test("text can be zoomed to 200% at the largest size", async ({ page }) => {
  await openPreview(page, "light", "extra-large");
  // A phone 640 px wide at 200% zoom leaves 320 px for the page.
  await page.setViewportSize({ width: 320, height: 450 });
  await page.getByRole("button", { name: "Usuń szarlotkę" }).click();
  const confirm = page.getByRole("button", { name: "Przenieś do kosza" }).last();
  await confirm.scrollIntoViewIfNeeded();
  await expect(confirm).toBeInViewport({ ratio: 1 });
});

test("the font contains every Polish letter", async ({ page }) => {
  await openPreview(page);
  const loaded = await page.evaluate(async () => {
    const letters = "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ„”–…";
    const style = getComputedStyle(document.documentElement);
    const family = style.getPropertyValue("--font-outfit").split(",")[0]!;
    return Promise.all(
      [400, 500].map(async (weight) => {
        const font = `${weight} 20px ${family}`;
        const faces = await document.fonts.load(font, letters);
        return faces.length > 0 && document.fonts.check(font, letters);
      }),
    );
  });
  expect(loaded).toEqual([true, true]);
});
