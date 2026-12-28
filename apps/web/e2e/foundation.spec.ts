import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// The region for notifications is outside <main> and is a status too.
const status = (page: Page) => page.locator("main").getByRole("status");

test("the page reaches the API and the database", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  await expect(page.getByRole("heading", { name: "Przepisy Marysi" })).toBeVisible();
  await expect(status(page)).toHaveText("Wszystko działa.");
});

test("a lost connection is explained in Polish and can be retried", async ({ page }) => {
  await page.route("**/health", (route) => route.abort());
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Spróbuj ponownie" });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(status(page)).toContainText("Brak połączenia.");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.unroute("**/health");
  await retry.click();
  await expect(status(page)).toHaveText("Wszystko działa.");
});

test("the page has no detectable accessibility problems", async ({ page }) => {
  await page.goto("/");
  await expect(status(page)).toHaveText("Wszystko działa.");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("an unknown address shows a Polish page", async ({ page }) => {
  const response = await page.goto("/nie-ma-takiej-strony");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Nie ma takiej strony" })).toBeVisible();
});

test("the design system page is not part of a production build", async ({ page }) => {
  const response = await page.goto("/design-system");
  expect(response?.status()).toBe(404);
});

test("a saved appearance and text size apply before the page is drawn", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("appearance", "dark");
    localStorage.setItem("text-size", "extra-large");
  });
  // Without the scripts of the app, only the one inside the page is left.
  await page.route("**/_next/static/**/*.js*", (route) => route.abort());
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("font-size", "26.6px");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(23, 29, 25)");
});
