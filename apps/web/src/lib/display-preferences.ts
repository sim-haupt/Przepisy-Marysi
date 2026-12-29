import { useSyncExternalStore } from "react";
import { COLOUR_THEMES } from "./colour-themes";
import {
  applyDisplayPreferences,
  type DisplayPreferences,
} from "./apply-display-preferences";

const DEFAULTS: DisplayPreferences = {
  colourTheme: "mono",
  appearance: "system",
  textSize: "standard",
};

const listeners = new Set<() => void>();
let current: DisplayPreferences | undefined;

function read(): DisplayPreferences {
  try {
    const colourTheme = localStorage.getItem("colour-theme");
    const appearance = localStorage.getItem("appearance");
    const textSize = localStorage.getItem("text-size");
    return {
      colourTheme:
        COLOUR_THEMES.find(({ value }) => value === colourTheme)?.value ??
        DEFAULTS.colourTheme,
      appearance:
        appearance === "light" || appearance === "dark"
          ? appearance
          : DEFAULTS.appearance,
      textSize:
        textSize === "large" || textSize === "extra-large" ? textSize : DEFAULTS.textSize,
    };
  } catch {
    return DEFAULTS;
  }
}

function update(next: DisplayPreferences) {
  current = next;
  applyDisplayPreferences(next);
  listeners.forEach((listener) => listener());
}

/** Applies and remembers a choice on this device. */
export function setDisplayPreferences(change: Partial<DisplayPreferences>) {
  const next = { ...(current ?? read()), ...change };
  try {
    // Only what was chosen: the rest keeps following the defaults.
    if (change.colourTheme) localStorage.setItem("colour-theme", change.colourTheme);
    if (change.appearance) localStorage.setItem("appearance", change.appearance);
    if (change.textSize) localStorage.setItem("text-size", change.textSize);
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
  update(next);
}

/** Follows the device's own dark mode and changes made in another tab. */
export function watchDisplayPreferences() {
  const reload = () => update(read());
  const reapply = () => applyDisplayPreferences(current ?? read());
  const darkMode = matchMedia("(prefers-color-scheme: dark)");
  reapply();
  darkMode.addEventListener("change", reapply);
  window.addEventListener("storage", reload);
  return () => {
    darkMode.removeEventListener("change", reapply);
    window.removeEventListener("storage", reload);
  };
}

export function useDisplayPreferences(): DisplayPreferences {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (current ??= read()),
    () => DEFAULTS,
  );
}
