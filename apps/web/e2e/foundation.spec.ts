import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the page reaches the API and the database", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  await expect(page.getByRole("heading", { name: "Przepisy Marysi" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Wszystko działa.");
});

test("a lost connection is explained in Polish and can be retried", async ({ page }) => {
  await page.route("**/health", (route) => route.abort());
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Spróbuj ponownie" });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("status")).toContainText("Brak połączenia.");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.unroute("**/health");
  await retry.click();
  await expect(page.getByRole("status")).toHaveText("Wszystko działa.");
});

test("the page has no detectable accessibility problems", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Wszystko działa.");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("an unknown address shows a Polish page", async ({ page }) => {
  const response = await page.goto("/nie-ma-takiej-strony");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Nie ma takiej strony" })).toBeVisible();
});
