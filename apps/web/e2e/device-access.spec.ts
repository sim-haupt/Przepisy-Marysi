import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { FAKE_OPENAI } from "../playwright.config";
import { createSetupLink, revoke } from "./fixtures";

// These tests start in a browser that is not authorized.

const notice = (page: Page) =>
  page.getByRole("heading", { name: "To jest prywatna książka kucharska." });
const openBook = (page: Page) => page.getByRole("button", { name: "Otwórz książkę" });

test("a device without access can only ask for access", async ({ page }) => {
  await page.goto("/");
  await expect(notice(page)).toBeVisible();
  await expect(page.locator("main")).toHaveText(
    "To jest prywatna książka kucharska." +
      "Wpisz swoje imię i poproś o dostęp. Na tym urządzeniu wystarczy zrobić to raz." +
      "Twoje imięPoproś o dostęp",
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.goto("/aktywacja");
  await expect(notice(page)).toBeVisible();
  expect((await page.request.get("/api/device-session")).status()).toBe(401);
});

test("a setup link authorizes one device until it is revoked", async ({ page, browser }, {
  project,
}) => {
  const name = `access ${project.name}`;
  const link = createSetupLink(name);
  const token = link.split("#")[1]!;
  const sent: string[] = [];
  page.on("request", (request) => {
    sent.push(request.url(), JSON.stringify(request.headers()));
  });

  await page.goto(link);
  await expect(openBook(page)).toBeVisible();
  // The token has left the address before anything can copy it from there.
  await expect(page).toHaveURL("/aktywacja");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await openBook(page).click();
  await expect(page.getByRole("heading", { name: "Przepisy Marysi" })).toBeVisible();
  await expect(page).toHaveURL("/");
  expect(sent.join("\n")).not.toContain(token);

  const [cookie, ...others] = await page.context().cookies();
  expect(others).toEqual([]);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict" });
  const visible = await page.evaluate(() =>
    JSON.stringify([document.cookie, { ...localStorage }, { ...sessionStorage }]),
  );
  expect(visible).toBe('["",{},{}]');

  // Later visits open the cookbook at once, also through the old link.
  await page.goto("/");
  await expect(page.getByRole("combobox")).toBeVisible();
  await page.goto("about:blank");
  await page.goto(link);
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("combobox")).toBeVisible();

  // The same link on another device.
  const stranger = await browser.newPage();
  await stranger.goto(link);
  await openBook(stranger).click();
  await expect(
    stranger.getByRole("heading", { name: "Ten link już nie działa" }),
  ).toBeVisible();
  await stranger.goto("/");
  await expect(notice(stranger)).toBeVisible();
  await stranger.close();

  revoke(name);
  await page.reload();
  await expect(notice(page)).toBeVisible();
});

test("a damaged link asks for a new one", async ({ page }) => {
  await page.goto("/aktywacja#abc");
  await expect(
    page.getByRole("heading", { name: "Ten link już nie działa" }),
  ).toBeVisible();
  await expect(page.getByText("Poproś o nowy link aktywacyjny.")).toBeVisible();
});

test("the owner grants access from the email, and the cookbook opens by itself", async ({
  page,
  browser,
}, { project }) => {
  const name = `asking ${project.name}`;
  const violations = async (on: Page) =>
    (await new AxeBuilder({ page: on }).analyze()).violations;

  await page.goto("/");
  await page.getByLabel("Twoje imię").fill(`E2E ${name}`);
  await page.getByRole("button", { name: "Poproś o dostęp" }).click();
  const waiting = page.getByRole("heading", { name: "Prośba o dostęp została wysłana." });
  await expect(waiting).toBeVisible();
  expect(await violations(page)).toEqual([]);
  // Coming back later does not start again.
  await page.reload();
  await expect(waiting).toBeVisible();
  expect((await page.request.get("/api/recipes")).status()).toBe(401);

  const emails = (await (await page.request.get(`${FAKE_OPENAI}/emails`)).json()) as {
    to: string[];
    subject: string;
    text: string;
  }[];
  const email = emails.findLast(({ subject }) => subject.endsWith(`E2E ${name}`))!;
  expect(email.to).toEqual(["owner@example.com"]);

  const ownersBrowser = await browser.newContext();
  const owner = await ownersBrowser.newPage();
  await owner.goto(/https?:\S+/.exec(email.text)![0]);
  await expect(owner).toHaveURL("/dostep");
  const allow = owner.getByRole("button", { name: "Zezwól na dostęp" });
  await expect(allow).toBeVisible();
  expect(await violations(owner)).toEqual([]);
  // Opening the link alone, as mail programs do, grants nothing.
  expect((await page.request.get("/api/recipes")).status()).toBe(401);
  await allow.click();
  await expect(
    owner.getByRole("heading", { name: "Dostęp został przyznany." }),
  ).toBeVisible();
  await owner.goto("/");
  await expect(notice(owner)).toBeVisible();
  await ownersBrowser.close();

  await expect(page.getByRole("combobox")).toBeVisible({ timeout: 20_000 });
  // The next visit opens the cookbook at once.
  await page.goto("/ulubione");
  await expect(page.getByRole("heading", { name: "Ulubione" })).toBeVisible();

  revoke(name);
  await page.reload();
  await expect(notice(page)).toBeVisible();
});

test("a damaged link from an email grants nothing", async ({ page }) => {
  await page.goto("/dostep#abc");
  await expect(
    page.getByRole("heading", { name: "Ten link już nie działa" }),
  ).toBeVisible();
});
