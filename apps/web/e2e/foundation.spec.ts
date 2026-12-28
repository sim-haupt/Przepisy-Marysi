import { expect, test } from "./fixtures";

test("an unknown address shows a Polish page", async ({ page }) => {
  const response = await page.goto("/nie-ma-takiej-strony");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Nie ma takiej strony" })).toBeVisible();
});

test("the design system page is not part of a production build", async ({ page }) => {
  const response = await page.goto("/design-system");
  expect(response?.status()).toBe(404);
});

test("a saved look and text size apply before the page is drawn", async ({ page }, {
  project,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("colour-theme", "nordic");
    localStorage.setItem("appearance", "dark");
    localStorage.setItem("text-size", "extra-large");
  });
  // Without the scripts of the app, only the one inside the page is left.
  await page.route("**/_next/static/**/*.js*", (route) => route.abort());
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS(
    "font-size",
    project.name === "phone" ? "23.8px" : "26.6px",
  );
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(19, 25, 31)");
});
