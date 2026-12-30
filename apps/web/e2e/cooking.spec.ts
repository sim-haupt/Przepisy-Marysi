import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * Timers, the screen, reading aloud and printing, on real recipes from the real API. The browser
 * of the tests has no voices, no speaker and no battery, so what it would do with them is recorded.
 */
const MARK = "[e2e]";

const word = () =>
  [...randomUUID().replaceAll("-", "")]
    .slice(0, 12)
    .map((digit) => String.fromCharCode(97 + parseInt(digit, 16)))
    .join("");

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const step = (page: Page, number: number) =>
  page
    .getByRole("region", { name: "Sposób przygotowania" })
    .getByRole("listitem")
    .nth(number - 1);

type Extra = { steps?: string[]; ingredients?: string[]; photo?: boolean };

/** Saves a recipe through the API, with the session of the page, and opens it. */
async function openRecipe(page: Page, { steps, ingredients, photo }: Extra = {}) {
  const name = `Żółty sernik ${word()}`;
  const id = randomUUID();
  await page.goto("/wiecej");
  await page.evaluate(
    async ({ id, name, steps, ingredients, photo, MARK }) => {
      let dishPhotoId: string | null = null;
      if (photo) {
        const canvas = new OffscreenCanvas(1200, 900);
        const context = canvas.getContext("2d")!;
        context.fillStyle = "#c98a3a";
        context.fillRect(0, 0, 1200, 900);
        context.fillStyle = "#f4e2b8";
        context.arc(600, 450, 200 + Math.random() * 100, 0, 7);
        context.fill();
        const upload = await fetch("/api/photos?role=DISH", {
          method: "POST",
          headers: { "content-type": "image/png" },
          body: await canvas.convertToBlob(),
        });
        dishPhotoId = ((await upload.json()) as { id: string }).id;
      }
      const answer = await fetch("/api/recipes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id,
          allowSimilar: true,
          recipe: {
            name,
            ingredientGroups: [
              { name: null, ingredients: ingredients.map((text) => ({ text })) },
            ],
            steps: steps.map((text) => ({ text })),
            tips: ["Najlepszy następnego dnia."],
            personalNotes: `${MARK} Przepis od cioci Zosi.`,
            categoryIds: [],
            tags: [],
            dishPhotoId,
            originalPhotoIds: [],
          },
        }),
      });
      if (!answer.ok) throw new Error(await answer.text());
    },
    {
      id,
      name,
      photo: photo ?? false,
      MARK,
      ingredients: ingredients ?? ["1/2 kg twarogu", "2 łyżki mąki", "1 cebula"],
      steps: steps ?? [
        "Rozgrzej piekarnik do 180°C. Dodaj 30 g masła.",
        "Mieszaj przez 30 sekund.",
        "Gotuj przez 15–20 minut.",
        "Piecz przez 1 godzinę i 20 minut.",
      ],
    },
  );
  await page.goto(`/przepisy/${id}`);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  if (steps?.length !== 0) await expect(step(page, 1)).toBeVisible();
  return { id, name };
}

async function problems(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

const noSidewaysScrolling = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );

/** Counts the tones of the alarm. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const counter = window as unknown as { tones: number };
    counter.tones = 0;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own `this`
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when?: number) {
      counter.tones += 1;
      start.call(this, when);
    };
  });
const tones = (page: Page) =>
  page.evaluate(() => (window as unknown as { tones: number }).tones);

/** A voice that speaks each sentence for a moment, or until it is told to go on. */
const addVoice = (page: Page, sentenceMs: number) =>
  page.addInitScript((sentenceMs) => {
    const said: string[] = [];
    let current: SpeechSynthesisUtterance | undefined;
    let timeout: ReturnType<typeof setTimeout>;
    const voice = { lang: "pl-PL", localService: true, default: true, name: "Test" };
    const synthesis = Object.assign(new EventTarget(), {
      pending: false,
      getVoices: (): object[] => [voice],
      speak(utterance: SpeechSynthesisUtterance) {
        said.push(utterance.text);
        current = utterance;
        setTimeout(() => void utterance.onstart?.({} as SpeechSynthesisEvent));
        timeout = setTimeout(() => {
          current = undefined;
          utterance.onend?.({} as SpeechSynthesisEvent);
        }, sentenceMs);
      },
      cancel() {
        clearTimeout(timeout);
        current = undefined;
      },
    });
    Object.defineProperty(synthesis, "speaking", {
      get: (): boolean => current !== undefined,
    });
    class Utterance {
      constructor(readonly text: string) {}
    }
    Object.defineProperty(window, "speechSynthesis", { value: synthesis });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: Utterance });
    Object.assign(window, { said });
  }, sentenceMs);
const said = (page: Page) =>
  page.evaluate(() => (window as unknown as { said: string[] }).said);

const addWakeLock = (page: Page) =>
  page.addInitScript(() => {
    const device = { locks: 0, refuses: false };
    class Lock extends EventTarget {
      released = false;
      release() {
        if (!this.released) {
          this.released = true;
          device.locks -= 1;
          this.dispatchEvent(new Event("release"));
        }
        return Promise.resolve();
      }
    }
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: () => {
          if (device.refuses)
            return Promise.reject(new DOMException("", "NotAllowedError"));
          device.locks += 1;
          return Promise.resolve(new Lock());
        },
      },
    });
    Object.assign(window, { device });
  });
const locks = (page: Page) =>
  page.evaluate(() => (window as unknown as { device: { locks: number } }).device.locks);

/** While the clock of the page stands still, loading needs a push. */
const appears = (page: Page, element: Locator) =>
  expect(async () => {
    await page.clock.runFor(20);
    await expect(element).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 10_000 });

test("timers start from a step, follow the user, survive a reload and ring", async ({
  page,
}) => {
  await listen(page);
  await page.clock.install();
  const { name } = await openRecipe(page);
  // From here on, time passes only when the test says so.
  await page.clock.pauseAt(Date.now() + 60_000);

  await expect(step(page, 1).getByRole("button")).toHaveCount(0);
  await expect(button(page, "Uruchom minutnik — 30 s")).toBeVisible();
  await button(page, "Uruchom minutnik — 1 godz. 20 min").click();
  const long = page.getByRole("group", { name: "Minutnik, krok 4" });
  await expect(long).toBeFocused();
  await expect(long.getByRole("timer")).toHaveText("1:20:00");
  await expect(long).toContainText("telefon może nie zadzwonić");

  // A range asks for how long.
  await button(page, "Uruchom minutnik — 15–20 min").click();
  const question = page.getByRole("dialog", { name: "Na ile nastawić minutnik?" });
  await expect(question.getByRole("button")).toHaveCount(7);
  await question.getByRole("button", { name: "18 min" }).click();
  const short = page.getByRole("group", { name: "Minutnik, krok 3" });
  await expect(short.getByRole("timer")).toHaveText("18:00");
  await expect(short).toBeFocused();

  await page.clock.runFor(60_000);
  await expect(short.getByRole("timer")).toHaveText("17:00");
  await expect(long.getByRole("timer")).toHaveText("1:19:00");
  await long.getByRole("button", { name: "Wstrzymaj" }).click();
  await short.getByRole("button", { name: "Dodaj 1 min" }).click();
  await expect(short.getByRole("timer")).toHaveText("18:00");
  await short.getByRole("button", { name: "Odejmij 1 min" }).click();
  await page.clock.runFor(60_000);
  await expect(short.getByRole("timer")).toHaveText("16:00");
  await expect(long.getByRole("timer")).toHaveText("1:19:00");

  // On another page, and after a reload.
  await page.getByRole("navigation").getByRole("link", { name: "Ulubione" }).click();
  await appears(page, page.getByRole("heading", { level: 1, name: "Ulubione przepisy" }));
  const bar = button(page, /^Minutnik: 1[56]:/);
  await expect(bar).toContainText("i jeszcze 1");
  await page.reload();
  await appears(page, button(page, /^Minutnik: 1[56]:/));
  await expect(button(page, /^Minutnik: 1[56]:/)).toContainText(
    "Dotknij, żeby włączyć dźwięk",
  );
  await button(page, /^Minutnik: 1[56]:/).click();
  const sheet = page.getByRole("dialog", { name: "Minutniki" });
  await expect(sheet.getByRole("listitem")).toHaveCount(2);
  await expect(sheet.getByRole("timer").last()).toHaveText("1:19:00");
  await sheet
    .getByRole("listitem")
    .last()
    .getByRole("button", { name: "Anuluj" })
    .click();
  await expect(sheet.getByRole("listitem")).toHaveCount(1);
  await sheet.getByRole("button", { name: "Zamknij" }).click();
  await button(page, "Cofnij").click();
  await expect(button(page, /^Minutnik:/)).toContainText("i jeszcze 1");

  expect(await tones(page)).toBe(0);
  await page.clock.runFor(16 * 60_000);
  await expect(page.getByText(`Czas minął: Krok 3, ${name}`)).toBeAttached();
  await expect.poll(() => tones(page)).toBeGreaterThan(0);
  await button(page, `Wyłącz: Krok 3, ${name}`).click();
  const count = await tones(page);
  await page.clock.runFor(10_000);
  expect(await tones(page), "it is quiet").toBe(count);

  // The other one is still there, and leads to its recipe.
  await button(page, /^Minutnik: 1:19:00/).click();
  await page.getByRole("link", { name: "Otwórz przepis" }).click();
  await appears(page, long.getByRole("button", { name: "Wznów" }));
  await long.getByRole("button", { name: "Anuluj" }).click();
  await expect(button(page, "Uruchom minutnik — 1 godz. 20 min")).toBeFocused();
  await expect(button(page, /^Minutnik:/)).toBeHidden();
});

test("a timer that ended while the book was closed says since when", async ({ page }) => {
  await page.clock.install();
  await openRecipe(page);
  await button(page, "Uruchom minutnik — 30 s").click();
  const address = page.url();
  await page.goto("about:blank");
  await page.clock.fastForward(600_000);
  await page.goto(address);
  await expect(step(page, 2)).toContainText("Czas minął");
  await expect(step(page, 2)).toContainText(/Koniec o \d+:\d\d/);
  await step(page, 2).getByRole("button", { name: "Wyłącz" }).click();
  await expect(button(page, "Uruchom minutnik — 30 s")).toBeVisible();
});

test("the screen stays on only while the device agrees and the recipe is open", async ({
  page,
}) => {
  await addWakeLock(page);
  await openRecipe(page);
  const toggle = page.getByRole("button", { name: "Nie wygaszaj ekranu" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(await locks(page)).toBe(1);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(await locks(page)).toBe(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("navigation").getByRole("link", { name: "Dodaj" }).click();
  await expect(toggle).toBeHidden();
  await expect.poll(() => locks(page)).toBe(0);

  await page.goBack();
  await page.evaluate(() => {
    (window as unknown as { device: { refuses: boolean } }).device.refuses = true;
  });
  await toggle.click();
  await expect(toggle).toHaveAccessibleDescription(/Telefon teraz na to nie pozwala/);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(await problems(page)).toEqual([]);
});

test("a browser without a wake lock says so", async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as { wakeLock?: unknown }).wakeLock;
  });
  await openRecipe(page);
  const toggle = page.getByRole("button", { name: "Nie wygaszaj ekranu" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(toggle).toHaveAccessibleDescription(/Ta przeglądarka tego nie potrafi/);
  expect(await problems(page)).toEqual([]);
});

test("the recipe is read aloud step by step", async ({ page }) => {
  await addVoice(page, 60_000);
  await openRecipe(page);
  const open = page.getByRole("button", { name: "Czytaj na głos" });
  await open.click();
  const sheet = page.getByRole("dialog", { name: "Czytaj na głos" });
  await expect(sheet.getByRole("radio", { name: "Cały przepis" })).toBeChecked();
  await sheet.getByRole("radio", { name: "Jeden krok" }).check();
  await sheet.getByRole("button", { name: "Krok 2" }).click();
  expect(await problems(page)).toEqual([]);
  await sheet.getByRole("radio", { name: "Sposób przygotowania" }).check();
  await sheet.getByRole("button", { name: "Odtwórz" }).click();

  const bar = page.getByRole("region", { name: "Czytanie na głos" });
  await expect(bar).toContainText("Czytam: Krok 1 z 4");
  await expect(step(page, 1)).toHaveAttribute("aria-current", "step");
  await expect(step(page, 1)).toBeInViewport();
  expect(await problems(page)).toEqual([]);
  await bar.getByRole("button", { name: "Następny krok" }).click();
  await expect(step(page, 2)).toHaveAttribute("aria-current", "step");
  await expect(step(page, 1)).not.toHaveAttribute("aria-current");
  await expect.poll(() => said(page)).toEqual(["Krok 1.", "Krok 2."]);
  await bar.getByRole("button", { name: "Wstrzymaj" }).click();
  await expect(bar).toContainText("Wstrzymane: Krok 2 z 4");
  await bar.getByRole("button", { name: "Kontynuuj" }).click();
  await expect.poll(() => said(page)).toEqual(["Krok 1.", "Krok 2.", "Krok 2."]);
  await bar.getByRole("button", { name: "Poprzedni krok" }).click();
  await expect(step(page, 1)).toHaveAttribute("aria-current", "step");
  await bar.getByRole("button", { name: "Zatrzymaj" }).click();
  await expect(bar).toBeHidden();
  await expect(open).toBeFocused();
  await expect(step(page, 1)).not.toHaveAttribute("aria-current");
});

test("the whole recipe is read in natural Polish and ends by itself", async ({
  page,
}) => {
  await addVoice(page, 20);
  const { name } = await openRecipe(page, {
    steps: ["Piecz w 180°C ok. 40 min."],
  });
  await page.getByRole("button", { name: "Czytaj na głos" }).click();
  await button(page, "Odtwórz").click();
  await expect.poll(async () => (await said(page)).at(-1)).toContain("Zosi");
  await expect(page.getByRole("region", { name: "Czytanie na głos" })).toBeHidden();
  expect((await said(page)).slice(0, 7)).toEqual([
    name,
    "Składniki.",
    "pół kilograma twarogu",
    "dwie łyżki mąki",
    "jedna cebula",
    "Krok 1.",
    "Piecz w 180 stopni Celsjusza około 40 minut.",
  ]);
});

test("a recipe without steps offers no steps to read", async ({ page }) => {
  await addVoice(page, 60_000);
  await openRecipe(page, { steps: [] });
  await expect(page.getByText("Sposób przygotowania")).toHaveCount(0);
  await page.getByRole("button", { name: "Czytaj na głos" }).click();
  await expect(page.getByRole("dialog").getByRole("radio")).toHaveCount(2);
  await button(page, "Odtwórz").click();
  const bar = page.getByRole("region", { name: "Czytanie na głos" });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button", { name: "Następny krok" })).toHaveCount(0);
  expect(await problems(page)).toEqual([]);
});

test("without a Polish voice, the page explains what to do", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(speechSynthesis, "getVoices", { value: () => [] });
  });
  await openRecipe(page);
  await page.getByRole("button", { name: "Czytaj na głos" }).click();
  await expect(page.getByText("Na tym urządzeniu nie ma polskiego głosu")).toBeVisible();
  await expect(button(page, "Odtwórz")).toBeHidden();
});

test("everything works at the same time, and an alarm stops the voice", async ({
  page,
}) => {
  await listen(page);
  await addVoice(page, 600_000);
  await addWakeLock(page);
  await page.clock.install();
  await openRecipe(page);
  await page.getByRole("button", { name: "Nie wygaszaj ekranu" }).click();
  await button(page, "Uruchom minutnik — 30 s").click();
  await page.getByRole("button", { name: "Czytaj na głos" }).click();
  await button(page, "Odtwórz").click();
  const bar = page.getByRole("region", { name: "Czytanie na głos" });
  await expect(bar).toContainText("Czytam");
  await expect(button(page, /^Minutnik: 0:/)).toBeVisible();
  await page.clock.runFor(31_000);
  await expect(bar).toContainText("Wstrzymane");
  await expect.poll(() => tones(page)).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Nie wygaszaj ekranu" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await problems(page)).toEqual([]);

  // Leaving ends the reading. The timer stays.
  await page.getByRole("navigation").getByRole("link", { name: "Dodaj" }).click();
  await expect(bar).toBeHidden();
  await expect(button(page, /^Wyłącz:/)).toBeVisible();
});

test("a timer for any time is set with the wheels and runs beside the others", async ({
  page,
}) => {
  const { name } = await openRecipe(page);
  await button(page, "Minutnik").click();
  const box = page.getByRole("dialog", { name: "Minutnik" });
  const wheel = (label: string) => box.getByRole("slider", { name: label });
  await expect(wheel("Minuty")).toHaveAttribute("aria-valuetext", "10 min");
  await expect(box.getByRole("button", { name: /^Uruchom/ })).toHaveText(
    "Uruchom — 10 min",
  );
  // The chosen number is in the middle from the start.
  await expect
    .poll(() => wheel("Minuty").evaluate((element) => element.scrollTop))
    .toBeGreaterThan(400);
  expect(await problems(page)).toEqual([]);

  // Turning, pressing a number that is in sight, and the keyboard.
  await wheel("Minuty").hover();
  await page.mouse.wheel(0, -2000);
  await expect(wheel("Minuty")).toHaveAttribute("aria-valuenow", "0");
  await expect(box.getByRole("button", { name: "Najpierw ustaw czas" })).toBeDisabled();
  await wheel("Minuty").getByText("2", { exact: true }).click();
  await expect(wheel("Minuty")).toHaveAttribute("aria-valuenow", "2");
  await wheel("Godziny").press("ArrowUp");
  await wheel("Sekundy").press("End");
  await wheel("Sekundy").press("ArrowUp");
  await wheel("Sekundy").press("ArrowDown");
  await box.getByRole("button", { name: "Uruchom — 1 godz. 2 min 58 s" }).click();
  await expect(box).toBeHidden();
  await expect(button(page, /^Minutnik: 1:02:5/)).toContainText(
    `Minutnik 1 godz. 2 min 58 s, ${name}`,
  );

  await button(page, "Minutnik").click();
  await button(page, "Uruchom — 10 min").click();
  await button(page, "Uruchom minutnik — 1 godz. 20 min").click();
  await expect(button(page, /^Minutnik: 9:5/)).toContainText("i jeszcze 2");
  await page.reload();
  await expect(button(page, /^Minutnik: 9:5/)).toContainText("i jeszcze 2");
});

test("the wheels fit narrow phones, large text and a phone on its side", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("appearance", "dark"));
  await openRecipe(page);
  for (const textSize of ["standard", "extra-large"]) {
    await page.evaluate((size) => {
      document.documentElement.dataset.textSize = size;
    }, textSize);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [667, 375],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const name of ["Czytaj na głos", "Minutnik", "Nie wygaszaj ekranu"])
        await expect(button(page, name)).toBeInViewport({ ratio: 1 });
      expect(await noSidewaysScrolling(page)).toBe(true);
      await button(page, "Minutnik").click();
      const start = button(page, "Uruchom — 10 min");
      await start.scrollIntoViewIfNeeded();
      await expect(start).toBeInViewport({ ratio: 1 });
      expect(await problems(page)).toEqual([]);
      await button(page, "Zamknij").click();
    }
  }
});

test("a timer beside the navigation leaves room for it on a phone on its side", async ({
  page,
}) => {
  await openRecipe(page);
  await button(page, "Uruchom minutnik — 1 godz. 20 min").click();
  for (const textSize of ["standard", "large", "extra-large"]) {
    await page.evaluate((size) => {
      document.documentElement.dataset.textSize = size;
    }, textSize);
    for (const [width, height] of [
      [568, 320],
      [667, 375],
      [844, 390],
    ] as const) {
      await page.setViewportSize({ width, height });
      expect(await noSidewaysScrolling(page)).toBe(true);
      const links = page.getByRole("navigation").getByRole("link");
      await expect(links).toHaveCount(4);
      for (const link of await links.all())
        await expect(link).toBeInViewport({ ratio: 1 });
      await expect(button(page, /^Minutnik:/)).toBeInViewport({ ratio: 1 });
    }
  }
});

test("a narrow phone with the largest text in dark mode keeps everything", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    localStorage.setItem("appearance", "dark");
    localStorage.setItem("text-size", "extra-large");
  });
  await addVoice(page, 60_000);
  await openRecipe(page, { photo: true });
  expect(await noSidewaysScrolling(page)).toBe(true);
  await button(page, "Uruchom minutnik — 1 godz. 20 min").click();
  await button(page, "Uruchom minutnik — 15–20 min").click();
  expect(await problems(page)).toEqual([]);
  await button(page, "Zamknij").click();
  await button(page, /^Minutnik:/).click();
  await expect(page.getByRole("dialog", { name: "Minutniki" })).toBeVisible();
  expect(await noSidewaysScrolling(page)).toBe(true);
  expect(await problems(page)).toEqual([]);
  await button(page, "Zamknij").click();
  await page.getByRole("button", { name: "Czytaj na głos" }).click();
  await button(page, "Odtwórz").click();
  await expect(page.getByRole("region", { name: "Czytanie na głos" })).toBeVisible();
  expect(await noSidewaysScrolling(page)).toBe(true);
  expect(await problems(page)).toEqual([]);
  // The bars leave enough of the page to read.
  const covered = await page.evaluate(() =>
    parseFloat(document.documentElement.style.getPropertyValue("--navigation-height")),
  );
  expect(covered).toBeLessThan(640 * 0.6);
});

test("a recipe is printed on white paper, with or without its photograph", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("appearance", "dark");
    const printer = window as unknown as { printed: string[] };
    printer.printed = [];
    window.print = () => {
      window.dispatchEvent(new Event("beforeprint"));
      const image = document.querySelector<HTMLImageElement>("[data-print] img");
      printer.printed.push(
        `${document.title}, ${image?.complete && image.naturalWidth > 0 ? "photo" : "no photo"}`,
      );
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  const { name } = await openRecipe(page, { photo: true });
  const paper = page.locator("[data-print]");
  const printed = () =>
    page.evaluate(() => (window as unknown as { printed: string[] }).printed);
  await expect(paper).toHaveCount(0);

  await button(page, "Drukuj").click();
  const sheet = page.getByRole("dialog", { name: "Drukuj przepis" });
  await expect(sheet.getByRole("checkbox", { name: "Zdjęcie potrawy" })).toBeChecked();
  expect(await problems(page)).toEqual([]);
  await sheet.getByRole("button", { name: "Drukuj", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(printed).toEqual([`${name}, photo`]);
  await expect(page).toHaveTitle(/^Przepis – /);

  await button(page, "Drukuj").click();
  await sheet.getByRole("checkbox", { name: "Zdjęcie potrawy" }).uncheck();
  await sheet.getByRole("checkbox", { name: "Moje notatki" }).check();
  await sheet.getByRole("button", { name: "Drukuj", exact: true }).click();
  await expect.poll(async () => (await printed()).at(-1)).toBe(`${name}, no photo`);

  await page.emulateMedia({ media: "print" });
  await expect(paper).toBeVisible();
  await expect(paper).toContainText("Przepis od cioci Zosi.");
  await expect(paper).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.getByRole("navigation")).toBeHidden();
  await expect(page.getByRole("button")).toHaveCount(0);
});

test("everything for cooking works without a connection", async ({ page }) => {
  await addVoice(page, 600_000);
  await page.addInitScript(() => {
    const printer = window as unknown as { printed: boolean[] };
    printer.printed = [];
    window.print = () => {
      const image = document.querySelector<HTMLImageElement>("[data-print] img");
      printer.printed.push(image !== null && image.naturalWidth > 0);
    };
  });
  const { id, name } = await openRecipe(page, { photo: true });
  await page.goto("/wiecej/bez-internetu");
  await expect(
    page.getByText("Wszystkie przepisy są zapisane na tym urządzeniu."),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("dt", { hasText: "Zdjęcia" }).locator("+ dd")).toHaveText(
    /^(\d+) z \1$/,
    { timeout: 20_000 },
  );
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.context().setOffline(true);

  await page.goto(`/przepisy/${id}`);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await button(page, "Uruchom minutnik — 30 s").click();
  await expect(page.getByRole("timer").first()).toHaveText(/^0:[12]\d$/);
  await page.getByRole("button", { name: "Czytaj na głos" }).click();
  await button(page, "Odtwórz").click();
  await expect(page.getByRole("region", { name: "Czytanie na głos" })).toContainText(
    "Czytam",
  );
  await button(page, "Drukuj").click();
  const sheet = page.getByRole("dialog", { name: "Drukuj przepis" });
  await sheet.getByRole("button", { name: "Drukuj", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { printed: boolean[] }).printed),
    )
    .toEqual([true]);
});

test("a photograph that does not load can be left out", async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => Object.assign(window, { wasPrinted: true });
  });
  await openRecipe(page, { photo: true });
  await page.route("**/api/photos/**", (route) => route.abort());
  await button(page, "Drukuj").click();
  await page.evaluate(() => {
    // What the page has loaded already would be used again.
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error("lost"));
  });
  const sheet = page.getByRole("dialog", { name: "Drukuj przepis" });
  await sheet.getByRole("button", { name: "Drukuj", exact: true }).click();
  await expect(sheet.getByRole("alert")).toContainText("Nie udało się wczytać zdjęcia.");
  await sheet.getByRole("checkbox", { name: "Zdjęcie potrawy" }).uncheck();
  await sheet.getByRole("button", { name: "Drukuj", exact: true }).click();
  await expect.poll(() => page.evaluate(() => "wasPrinted" in window)).toBe(true);
});

test("a long recipe takes no more paper than it needs", async ({ page }) => {
  await openRecipe(page, {
    ingredients: Array.from({ length: 24 }, (_, index) => `${index + 1} łyżki mąki`),
    steps: Array.from({ length: 14 }, () =>
      "Zagnieć ciasto i odstaw je na pół godziny. ".repeat(4).trim(),
    ),
  });
  const file = await page.pdf({ preferCSSPageSize: true });
  expect(file.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
});

test("a timer that is up sends a notification to a device that allows it", async ({
  page,
  context,
}) => {
  const id = randomUUID();
  const endpoint = `http://localhost:4010/push/${id}`;
  await context.grantPermissions(["notifications"]);
  // The browser of the tests has no push service, so the API sends to a stand-in.
  await page.addInitScript((endpoint) => {
    const bytes = (text: string) =>
      btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    let current: object | null = null;
    PushManager.prototype.getSubscription = () =>
      Promise.resolve(current as PushSubscription | null);
    PushManager.prototype.subscribe = async () => {
      const pair = await crypto.subtle.generateKey(
        { name: "ECDH", namedCurve: "P-256" },
        true,
        ["deriveBits"],
      );
      const point = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
      const keys = {
        p256dh: bytes(String.fromCharCode(...point)),
        auth: bytes("0123456789abcdef"),
      };
      current = { toJSON: () => ({ endpoint, keys }) };
      return current as PushSubscription;
    };
  }, endpoint);
  const received = async () => Number(await (await page.request.get(endpoint)).text());

  const { name } = await openRecipe(page);
  await button(page, "Minutnik").click();
  const box = page.getByRole("dialog", { name: "Minutnik" });
  await expect(box.getByText(/dostaniesz powiadomienie/)).toBeVisible();
  await box.getByRole("slider", { name: "Minuty" }).press("Home");
  for (let second = 0; second < 5; second += 1)
    await box.getByRole("slider", { name: "Sekundy" }).press("ArrowUp");
  const planned = page.waitForResponse(
    (response) => response.url().endsWith("/timer-notifications") && response.ok(),
  );
  await box.getByRole("button", { name: "Uruchom — 5 s" }).click();
  await planned;
  // One that is cancelled sends nothing.
  await button(page, "Uruchom minutnik — 30 s").click();
  await step(page, 2).getByRole("button", { name: "Anuluj" }).click();
  // Closed, as on a phone that lies on the table.
  await page.goto("about:blank");
  await expect.poll(received, { timeout: 15_000 }).toBe(1);

  // What the service worker makes of such a message.
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  const devtools = await context.newCDPSession(page);
  const registration = new Promise<string>((resolve) => {
    devtools.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      if (registrations[0]) resolve(registrations[0].registrationId);
    });
  });
  await devtools.send("ServiceWorker.enable");
  await devtools.send("ServiceWorker.deliverPushMessage", {
    origin: new URL(page.url()).origin,
    registrationId: await registration,
    data: JSON.stringify({
      web_push: 8030,
      notification: { title: "Czas minął", body: `Krok 3, ${name}`, tag: id },
    }),
  });
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready;
        const shown = await registration.getNotifications();
        return shown.map(({ title, body }) => `${title}: ${body}`);
      }),
    )
    .toEqual([`Czas minął: Krok 3, ${name}`]);
});

test("an iPhone hears how to get notifications", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    localStorage.setItem("text-size", "extra-large");
    // As Safari does outside the home screen.
    Reflect.deleteProperty(window, "PushManager");
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone)" });
  });
  await openRecipe(page);
  await button(page, "Minutnik").click();
  await button(page, "Włącz powiadomienia").click();
  const help = page.getByRole("dialog", { name: "Jak włączyć powiadomienia" });
  await expect(help.getByText(/Do ekranu początkowego/)).toBeVisible();
  expect(await noSidewaysScrolling(page)).toBe(true);
  expect(await problems(page)).toEqual([]);
  await help.getByRole("button", { name: "Zamknij" }).click();
  await expect(button(page, /^Uruchom — 10/)).toBeVisible();
});
