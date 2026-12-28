import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { createSetupLink, revoke } from "./fixtures";

// These tests start in a browser that is not authorized.

const notice = (page: Page) =>
  page.getByRole("heading", { name: "To jest prywatna książka kucharska." });
const openBook = (page: Page) => page.getByRole("button", { name: "Otwórz książkę" });

test("a device without access sees only the private notice", async ({ page }) => {
  await page.goto("/");
  await expect(notice(page)).toBeVisible();
  await expect(page.locator("main")).toHaveText(
    "To jest prywatna książka kucharska.Aby uzyskać dostęp, otwórz link aktywacyjny.",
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
  await expect(page.getByText("Tu powstaje Twoja książka kucharska.")).toBeVisible();
  await page.goto("about:blank");
  await page.goto(link);
  await expect(page).toHaveURL("/");
  await expect(page.getByText("Tu powstaje Twoja książka kucharska.")).toBeVisible();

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
