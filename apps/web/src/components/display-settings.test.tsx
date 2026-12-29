import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { displayPreferencesScript } from "@/lib/apply-display-preferences";

const root = document.documentElement;
let deviceIsDark: boolean;

beforeEach(() => {
  localStorage.clear();
  deviceIsDark = false;
  // jsdom has no matchMedia.
  vi.stubGlobal("matchMedia", () => ({
    matches: deviceIsDark,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.resetModules();
});

/** A new copy of the modules, as after opening the page again. */
async function openSettings() {
  const { DisplaySettings } = await import("./display-settings");
  const { watchDisplayPreferences } = await import("@/lib/display-preferences");
  render(<DisplaySettings />);
  return watchDisplayPreferences();
}

const chosen = () =>
  screen
    .getAllByRole<HTMLInputElement>("radio")
    .filter((radio) => radio.checked)
    .map((radio) => radio.labels?.[0]?.textContent);

it("starts with the look of the device and standard text", async () => {
  deviceIsDark = true;
  await openSettings();
  expect(chosen()).toEqual(["Czerń i biel", "Jak w telefonie", "Standardowa"]);
  expect(root.dataset).toMatchObject({
    palette: "mono",
    theme: "dark",
    textSize: "standard",
  });
  expect(localStorage).toHaveLength(0);
});

it("applies a choice at once and saves it", async () => {
  await openSettings();
  await userEvent.click(screen.getByRole("radio", { name: "Skandynawski błękit" }));
  expect(root.dataset).toMatchObject({ palette: "nordic", theme: "light" });
  await userEvent.click(screen.getByRole("radio", { name: "Ciemny" }));
  await userEvent.click(screen.getByRole("radio", { name: "Duża" }));
  expect(chosen()).toEqual(["Skandynawski błękit", "Ciemny", "Duża"]);
  expect(root.dataset).toMatchObject({
    palette: "nordic",
    theme: "dark",
    textSize: "large",
  });
  expect({ ...localStorage }).toEqual({
    "colour-theme": "nordic",
    appearance: "dark",
    "text-size": "large",
  });
});

it("a saved green theme is there before the page is drawn", () => {
  localStorage.setItem("colour-theme", "sage");
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call
  new Function(displayPreferencesScript)();
  expect(root.dataset.palette).toBe("sage");
});

it("saves only what was chosen, so the rest follows the defaults", async () => {
  await openSettings();
  await userEvent.click(screen.getByRole("radio", { name: "Duża" }));
  expect({ ...localStorage }).toEqual({ "text-size": "large" });
});

it("follows a change made in another tab", async () => {
  const stop = await openSettings();
  localStorage.setItem("text-size", "extra-large");
  act(() => void window.dispatchEvent(new StorageEvent("storage")));
  expect(chosen()).toEqual(["Czerń i biel", "Jak w telefonie", "Bardzo duża"]);
  expect(root.dataset.textSize).toBe("extra-large");
  stop();
});

it("still works when the browser blocks storage", async () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  });
  await openSettings();
  await userEvent.click(screen.getByRole("radio", { name: "Ciemny" }));
  expect(root.dataset.theme).toBe("dark");
});

it("the script inside the page ignores damaged values", () => {
  localStorage.setItem("colour-theme", "pink");
  localStorage.setItem("appearance", "purple");
  localStorage.setItem("text-size", "9000");
  // The same way the browser runs it: as text, without anything around it.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call
  new Function(displayPreferencesScript)();
  expect(root.dataset).toMatchObject({
    palette: "mono",
    theme: "light",
    textSize: "standard",
  });
});
