import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { BrowserContext, Page } from "@playwright/test";
import { authorize, expect, revoke, runCommand, test } from "./fixtures";

/*
 * The cookbook without a connection, in a real browser with its real storage, against the
 * production build. `context.setOffline` cuts the network of the pages and of the service
 * worker. `page.request` still works then, and plays another device.
 */
const MARK = "[e2e]";
const ORIGIN = { origin: "http://localhost:3000" };
const OFFLINE = "Brak internetu. Możesz korzystać z zapisanych przepisów.";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const recipe = (page: Page, name: string) =>
  page.getByRole("list", { name: "Przepisy" }).getByRole("link", { name, exact: true });
/** The collection can be long, so the page opens with a search for this recipe. */
const KNOWN = "Mizeria";
const HOME = `/?szukaj=${KNOWN}`;
/** The one that says something. Others are empty and wait. */
const alert = (page: Page) => page.getByRole("alert").filter({ hasText: /\S/ });
/** Letters only, because the cookbook asks about names that differ in little else. */
const uniqueName = (name: string) =>
  `${name} ${randomUUID()
    .replace(/\W/g, "")
    .replace(/\d/g, (digit) => String.fromCharCode(103 + Number(digit)))}`;

type Content = {
  name: string;
  dishPhotoId?: string | null;
  originalPhotoIds?: string[];
};

const toBody = ({ name, dishPhotoId = null, originalPhotoIds = [] }: Content) => ({
  name,
  ingredientGroups: [{ name: null, ingredients: [{ text: "3 szczypty testu" }] }],
  steps: [{ text: "Wymieszać i odstawić." }],
  tips: [],
  personalNotes: MARK,
  categoryIds: [],
  tags: [],
  dishPhotoId,
  originalPhotoIds,
});

/** Saves a recipe as another device would. */
async function addRecipe(page: Page, content: Content): Promise<string> {
  const id = randomUUID();
  const response = await page.request.post("/api/recipes", {
    headers: ORIGIN,
    data: { id, allowSimilar: true, recipe: toBody(content) },
  });
  expect(response.ok()).toBe(true);
  return id;
}

async function changeElsewhere(page: Page, id: string, name: string) {
  const { version } = (await (await page.request.get(`/api/recipes/${id}`)).json()) as {
    version: number;
  };
  const response = await page.request.put(`/api/recipes/${id}`, {
    headers: ORIGIN,
    data: { version, recipe: toBody({ name }) },
  });
  expect(response.ok()).toBe(true);
}

const nameOnServer = async (page: Page, id: string) => {
  const response = await page.request.get(`/api/recipes/${id}`);
  return response.ok()
    ? ((await response.json()) as { name: string }).name
    : response.status();
};

/** Opens the cookbook and waits until this device has everything. */
async function synchronize(page: Page) {
  await page.goto("/wiecej/bez-internetu");
  await expect(
    page.getByText("Wszystkie przepisy są zapisane na tym urządzeniu."),
  ).toBeVisible({ timeout: 25_000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller) return;
    await new Promise((resolve) =>
      navigator.serviceWorker.addEventListener("controllerchange", resolve),
    );
  });
}

async function goOffline(page: Page) {
  await page.context().setOffline(true);
  await expect(page.getByText(OFFLINE)).toBeVisible();
}

async function goOnline(page: Page) {
  await page.context().setOffline(false);
  await expect(page.getByText(OFFLINE)).toBeHidden({ timeout: 15_000 });
}

async function fillForm(page: Page, name: string) {
  await page.getByLabel("Nazwa przepisu").fill(name);
  await page.getByRole("textbox", { name: "Składnik 1", exact: true }).fill("2 jajka");
  await page.getByRole("textbox", { name: "Krok 1", exact: true }).fill("Ubić.");
  await button(page, /^Moje notatki/).click();
  await page.getByRole("textbox", { name: "Moje notatki" }).fill(MARK);
}

async function problems(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
}

/** Everything that the browser has stored for the cookbook. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const files: { cache: string; path: string; type: string; text: string }[] = [];
    for (const cache of await caches.keys()) {
      const opened = await caches.open(cache);
      for (const request of await opened.keys()) {
        const { pathname, search } = new URL(request.url);
        const response = (await opened.match(request))!;
        const type = response.headers.get("content-type") ?? "";
        const text = /text|json|component/.test(type) ? await response.text() : "";
        files.push({ cache, path: pathname + search, type, text });
      }
    }
    const recipes = await new Promise<{ name: string }[]>((resolve, reject) => {
      const opening = indexedDB.open("cookbook-copy");
      opening.onerror = () => reject(new Error("No copy"));
      opening.onsuccess = () => {
        const db = opening.result;
        const all = db.transaction("recipes").objectStore("recipes").getAll();
        all.onsuccess = () => {
          db.close();
          resolve(all.result as { name: string }[]);
        };
      };
    });
    return { files, recipes, drafts: Object.keys(localStorage) };
  });

test("opens, reloads and moves between pages without a connection", async ({ page }) => {
  await synchronize(page);
  await page.goto(HOME);
  await expect(recipe(page, KNOWN)).toBeVisible();
  await goOffline(page);

  // The chosen colours are kept on the device as well.
  await page.evaluate(() => localStorage.setItem("colour-theme", "nordic"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "nordic");
  await expect(page.getByText(OFFLINE)).toBeVisible();
  await recipe(page, KNOWN).click();
  await expect(page.getByRole("heading", { level: 1, name: KNOWN })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Składniki" }).getByRole("listitem").first(),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Sposób przygotowania" })).toBeVisible();
  expect(await problems(page)).toEqual([]);

  // The address of a recipe that this device has never opened as a page.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: KNOWN })).toBeVisible();
  await page.goBack();
  await expect(recipe(page, KNOWN)).toBeVisible();

  for (const [path, heading] of [
    ["/ulubione", /Ulubione/],
    ["/dodaj", "Dodaj przepis"],
    ["/dodaj/recznie", "Nowy przepis"],
    ["/wiecej/kategorie", "Kategorie"],
    ["/wiecej/wyglad", "Wygląd i wielkość tekstu"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
});

test("searches, suggests, filters and shows favourites without a connection", async ({
  page,
}) => {
  const name = uniqueName("Ulubiona szarlotka");
  const id = await addRecipe(page, { name });
  await page.request.put(`/api/recipes/${id}/favourite`, {
    headers: ORIGIN,
    data: { isFavourite: true },
  });
  await synchronize(page);
  await goOffline(page);
  await page.goto("/");
  const field = page.getByRole("combobox");
  await field.fill("golompki");
  await expect(recipe(page, "Gołąbki w sosie pomidorowym")).toBeVisible();
  await expect(recipe(page, KNOWN)).toBeHidden();

  await field.fill("");
  await field.pressSequentially("jab");
  const list = page.getByRole("listbox", { name: "Podpowiedzi" });
  await expect(list.getByRole("option", { name: "Jabłka", exact: true })).toBeVisible();
  await field.fill("");
  await field.press("Escape");

  await page.goto("/");
  await page
    .getByRole("group", { name: /kategori/i })
    .getByRole("button", { name: "Zupy", exact: true })
    .or(page.getByRole("button", { name: "Zupy", exact: true }))
    .first()
    .click();
  await expect(recipe(page, "Żurek na domowym zakwasie")).toBeVisible();
  await expect(recipe(page, KNOWN)).toBeHidden();

  await page.goto("/ulubione");
  await expect(recipe(page, name)).toBeVisible();
  await expect(recipe(page, KNOWN)).toBeHidden();
});

test("shows photographs that were kept", async ({ page }) => {
  await page.goto("/");
  const upload = async (role: string, colour: string) => {
    const data = await page.evaluate((colour) => {
      const canvas = Object.assign(document.createElement("canvas"), {
        width: 1800,
        height: 1350,
      });
      const context = canvas.getContext("2d")!;
      context.fillStyle = colour;
      context.fillRect(0, 0, 1800, 1350);
      context.fillStyle = "white";
      context.fillText(crypto.randomUUID(), 100, 100);
      return canvas.toDataURL("image/jpeg").split(",")[1]!;
    }, colour);
    const response = await page.request.post(`/api/photos?role=${role}`, {
      headers: { ...ORIGIN, "content-type": "image/jpeg" },
      data: Buffer.from(data, "base64"),
    });
    expect(response.ok()).toBe(true);
    return ((await response.json()) as { id: string }).id;
  };
  const name = uniqueName("Tort ze zdjęciem");
  const photoIds = [await upload("DISH", "teal"), await upload("ORIGINAL", "olive")];
  const id = await addRecipe(page, {
    name,
    dishPhotoId: photoIds[0],
    originalPhotoIds: photoIds.slice(1),
  });
  await synchronize(page);
  const photos = page.locator("dt", { hasText: "Zdjęcia" }).locator("+ dd");
  // The numbers can still be the ones from before this recipe, so its own photographs count.
  await expect
    .poll(
      () =>
        page.evaluate(async (ids) => {
          const cache = await caches.open("photographs-1");
          const kept = await Promise.all(
            ids.map((id) => cache.match(`/api/photos/${id}`, { ignoreSearch: true })),
          );
          return kept.every(Boolean);
        }, photoIds),
      { timeout: 25_000 },
    )
    .toBe(true);
  await expect(photos).toHaveText(/^(\d+) z \1$/, { timeout: 25_000 });
  await goOffline(page);

  const isShown = (image: ReturnType<Page["locator"]>) =>
    expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(100);
  await page.goto("/");
  // Tests that run beside this one add newer recipes above it, and photographs load only near the screen.
  const card = page.locator("article", { hasText: name });
  await card.scrollIntoViewIfNeeded();
  await isShown(card.locator("img"));
  await page.goto(`/przepisy/${id}`);
  await isShown(page.locator("header img"));
  const originals = page.getByRole("region", { name: "Oryginalny przepis" });
  await originals.scrollIntoViewIfNeeded();
  await isShown(originals.locator("img"));
  await originals.getByRole("button").first().click();
  const viewer = page.getByRole("dialog");
  await isShown(viewer.locator("img"));
  await expect(viewer.getByText(/wymaga połączenia z internetem/)).toBeVisible();
});

test("keeps a new recipe on the device and saves it when the connection is back", async ({
  page,
}) => {
  await synchronize(page);
  await goOffline(page);
  await page.goto("/dodaj/recznie");
  const name = uniqueName("Placek");
  await fillForm(page, name);

  // An unfinished recipe survives a reload.
  await page.reload();
  await button(page, "Wróć do przepisu").click();
  await expect(page.getByLabel("Nazwa przepisu")).toHaveValue(name);

  await button(page, /^Zapisz( przepis)?$/).click();
  await page.waitForURL(/\/przepisy\/[\w-]+$/);
  const id = page.url().split("/").at(-1)!;
  await expect(
    page.getByText("Zapisano na tym urządzeniu.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Przepis został zapisany")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText(/nie ma jeszcze w książce/)).toBeVisible();
  expect(await problems(page)).toEqual([]);
  expect(await nameOnServer(page, id)).toBe(404);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await page.goto("/");
  await expect(page.locator("article", { hasText: name })).toContainText(
    "Zapisano na tym urządzeniu",
  );

  await goOnline(page);
  await expect(page.getByText(`Przepis został zapisany: „${name}”.`)).toBeVisible();
  expect(await nameOnServer(page, id)).toBe(name);
  await expect(page.locator("article", { hasText: name })).toBeVisible();
  await expect(page.locator("article", { hasText: name })).not.toContainText(
    "Zapisano na tym urządzeniu",
  );
  expect((await stored(page)).drafts.filter((key) => key.includes("new"))).toEqual([]);
});

test("asks what to do when a recipe was changed on another device", async ({ page }) => {
  const before = uniqueName("Bigos");
  const id = await addRecipe(page, { name: before });
  await synchronize(page);
  await goOffline(page);
  await page.goto(`/przepisy/${id}/popraw`);
  await page.getByLabel("Nazwa przepisu").fill(`${before} mój`);
  await button(page, /^Zapisz( przepis)?$/).click();
  await page.waitForURL(/\/przepisy\/[\w-]+$/);
  await expect(
    page.getByRole("heading", { level: 1, name: `${before} mój` }),
  ).toBeVisible();

  await changeElsewhere(page, id, `${before} siostry`);
  await goOnline(page);
  await expect(page.getByText(/zmienił się w książce w międzyczasie/)).toBeVisible();
  // The saved one is on the page, and nothing was overwritten.
  await expect(
    page.getByRole("heading", { level: 1, name: `${before} siostry` }),
  ).toBeVisible();
  expect(await nameOnServer(page, id)).toBe(`${before} siostry`);
  expect(await problems(page)).toEqual([]);

  await page.goto("/");
  await link(page, "Zobacz, co zrobić").click();
  await link(page, "Otwórz i zdecyduj").click();
  await expect(page.getByLabel("Nazwa przepisu")).toHaveValue(`${before} mój`);
  await button(page, /^Zapisz( przepis)?$/).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await nameOnServer(page, id)).toBe(`${before} siostry`);
  await page.getByRole("dialog").getByRole("button", { name: /moj/i }).click();
  await page.waitForURL(/\/przepisy\/[\w-]+$/);
  expect(await nameOnServer(page, id)).toBe(`${before} mój`);
});

test("takes over changes and deletions, and never brings a deleted recipe back", async ({
  page,
}) => {
  const [kept, gone, edited] = ["Pierogi", "Kluski", "Knedle"].map(uniqueName) as [
    string,
    string,
    string,
  ];
  const keptId = await addRecipe(page, { name: kept });
  const goneId = await addRecipe(page, { name: gone });
  const editedId = await addRecipe(page, { name: edited });
  await synchronize(page);
  await goOffline(page);
  await page.goto(`/przepisy/${editedId}/popraw`);
  await page.getByLabel("Nazwa przepisu").fill(`${edited}nowe`);
  await button(page, /^Zapisz( przepis)?$/).click();
  await page.waitForURL(/\/przepisy\/[\w-]+$/);
  await page.goto("/");
  await expect(recipe(page, gone)).toBeVisible();

  await changeElsewhere(page, keptId, `${kept} ruskie`);
  runCommand("fixtures", "trash", goneId);
  runCommand("fixtures", "trash", editedId);
  await goOnline(page);
  await expect(recipe(page, `${kept} ruskie`)).toBeVisible();
  await expect(recipe(page, gone)).toBeHidden();
  await expect(link(page, "Zobacz, co zrobić")).toBeVisible();
  expect(await nameOnServer(page, editedId)).toBe(404);
  await expect
    .poll(async () => (await stored(page)).recipes.map(({ name }) => name))
    .not.toContain(gone);

  // Only the user can save it again, as a new recipe.
  await page.goto(`/przepisy/${editedId}`);
  await expect(page.getByText(/usunięty z książki/)).toBeVisible();
  await link(page, "Otwórz i zdecyduj").click();
  await button(page, /^Zapisz( przepis)?$/).click();
  await button(page, "Zapisz jako nowy przepis").click();
  await page.waitForURL((url) => /^\/przepisy\/[\w-]+$/.test(url.pathname));
  const newId = page.url().split("/").at(-1)!;
  expect(newId).not.toBe(editedId);
  expect(await nameOnServer(page, newId)).toBe(`${edited}nowe`);
  expect(await nameOnServer(page, editedId)).toBe(404);
});

test("says what needs the internet, and takes nothing else away", async ({ page }) => {
  await synchronize(page);
  await goOffline(page);
  await page.goto("/dodaj");
  await expect(page.getByText("Ta funkcja wymaga połączenia z internetem.")).toHaveCount(
    3,
  );
  expect(await problems(page)).toEqual([]);
  await page.goto("/dodaj/tekst");
  await page.getByRole("textbox").fill(`${MARK} Sernik: ser, jajka. Upiec.`);
  await page.getByRole("button", { name: "Uporządkuj przepis" }).click();
  await expect(alert(page)).toContainText("Ta funkcja wymaga połączenia z internetem.");
  await page.goto(HOME);
  await button(page, "Do ulubionych: Mizeria").click();
  await expect(alert(page)).toContainText("Ta funkcja wymaga połączenia z internetem.");
  await expect(button(page, "Do ulubionych: Mizeria")).toBeVisible();
});

test("keeps nothing private in the caches of the app", async ({ page }) => {
  await synchronize(page);
  await page.goto(HOME);
  await recipe(page, KNOWN).click();
  await expect(page.getByRole("region", { name: "Składniki" })).toBeVisible();
  const { files } = await stored(page);
  expect(files.length).toBeGreaterThan(30);
  // The logo and the icon of the tab.
  expect(files.filter(({ path }) => /\/avatar\.[^/]*webp$/.test(path))).toHaveLength(1);
  expect(files.filter(({ path }) => path.startsWith("/icon.png"))).toHaveLength(1);
  const fromApi = files.filter(({ path }) => path.startsWith("/api/"));
  expect(fromApi.filter(({ cache }) => cache !== "photographs-1")).toEqual([]);
  expect(fromApi.filter(({ path }) => !path.startsWith("/api/photos/"))).toEqual([]);
  expect(files.filter(({ text }) => text.includes(KNOWN))).toEqual([]);
});

test("shows the same page of a recipe as the server", async ({ page }) => {
  await synchronize(page);
  const id = randomUUID();
  // Next.js adds a random number to each answer, and a new one asks for a page twice.
  for (const path of [`/przepisy/${id}`, `/przepisy/${id}/popraw`]) {
    const online = await (await page.request.get(path)).text();
    await page.context().setOffline(true);
    const offline = await page.evaluate(
      async ({ path, id }) => {
        const cache = await caches.open(
          (await caches.keys()).find((name) => name.startsWith("app-"))!,
        );
        const sample = "00000000-0000-4000-8000-000000000001";
        const kept = await cache.match(path.replace(id, sample));
        return (await kept!.text()).replaceAll(sample, id);
      },
      { path, id },
    );
    await page.context().setOffline(false);
    expect(offline).toBe(online);
  }
});

test("takes a new version of the app, and forgets the one before the last", async ({
  page,
}) => {
  await synchronize(page);
  const deploy = (version: string) =>
    page.evaluate(async (version) => {
      const changed = new Promise((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", resolve, {
          once: true,
        }),
      );
      await navigator.serviceWorker.register(`/service-worker.js?v=${version}`);
      await changed;
    }, version);
  const builds = () =>
    page.evaluate(async () =>
      (await caches.keys()).filter((name) => name.startsWith("app-")),
    );
  const [first] = (await stored(page)).files
    .map(({ cache }) => cache)
    .filter((name) => name.startsWith("app-"));
  await deploy("second");
  await expect.poll(builds).toEqual([first, "app-second"]);
  await deploy("third");
  await expect.poll(builds).toEqual(["app-second", "app-third"]);
  expect((await stored(page)).recipes.length).toBeGreaterThan(0);
  await goOffline(page);
  await page.goto(HOME);
  await expect(recipe(page, KNOWN)).toBeVisible();
});

test("works with a connection when the storage is full, and says so", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const full = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
    IDBObjectStore.prototype.put = full;
    Cache.prototype.put = () =>
      Promise.reject(new DOMException("Full", "QuotaExceededError"));
    Storage.prototype.setItem = full;
  });
  await page.goto(HOME);
  await expect(recipe(page, KNOWN)).toBeVisible();
  await page.goto("/wiecej/bez-internetu");
  await expect(page.getByText(/Na tym urządzeniu brakuje miejsca/)).toBeVisible();
  expect(await problems(page)).toEqual([]);

  await page.goto("/dodaj/recznie");
  const name = uniqueName("Bez miejsca");
  await fillForm(page, name);
  await page.context().setOffline(true);
  await button(page, /^Zapisz( przepis)?$/).click();
  // Nothing claims that it is stored anywhere, and the form stays.
  await expect(alert(page)).toBeVisible();
  await expect(page.getByText("Zapisano na tym urządzeniu")).toHaveCount(0);
  await expect(page.getByLabel("Nazwa przepisu")).toHaveValue(name);
  await page.context().setOffline(false);
  await button(page, /^Zapisz( przepis)?$/).click();
  await expect(page.getByText("Przepis został zapisany.")).toBeVisible();
});

test("empties a device whose access was revoked, once it is back online", async ({
  browser,
}, { project, workerIndex }) => {
  const name = `offline ${project.name} ${workerIndex}`;
  const context: BrowserContext = await browser.newContext({
    ...project.use,
    storageState: await authorize(browser, name),
  });
  const page = await context.newPage();
  try {
    await synchronize(page);
    await goOffline(page);
    await page.goto("/dodaj/recznie");
    await fillForm(page, "Tajny przepis");
    revoke(name);
    // Without a connection, nothing can tell the device.
    await page.goto(HOME);
    await expect(recipe(page, KNOWN)).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText("To jest prywatna książka kucharska.")).toBeVisible({
      timeout: 20_000,
    });
    await expect
      .poll(async () => {
        const { files, recipes, drafts } = await stored(page);
        const photos = files.filter(({ path }) => path.startsWith("/api/"));
        return [...recipes, ...photos, ...drafts.filter((key) => key.includes("draft"))];
      })
      .toEqual([]);
    await context.setOffline(true);
    await page.reload();
    await expect(button(page, "Spróbuj ponownie")).toBeVisible();
    await expect(page.getByText(KNOWN)).toHaveCount(0);
  } finally {
    revoke(name);
    await context.close();
  }
});
