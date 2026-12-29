import type { ColourTheme } from "./colour-themes";

export type DisplayPreferences = {
  colourTheme: ColourTheme;
  appearance: "light" | "dark" | "system";
  textSize: "standard" | "large" | "extra-large";
};

/**
 * Puts the saved colour theme, appearance and text size on <html>. Without an argument it reads them from
 * the browser's storage.
 *
 * This function is also copied into the page as text, to run before anything is drawn. It
 * must not use anything from outside its own body.
 */
export function applyDisplayPreferences(preferences?: DisplayPreferences) {
  let colourTheme: string | null = null;
  let appearance: string | null = null;
  let textSize: string | null = null;
  if (preferences) {
    ({ colourTheme, appearance, textSize } = preferences);
  } else {
    try {
      colourTheme = localStorage.getItem("colour-theme");
      appearance = localStorage.getItem("appearance");
      textSize = localStorage.getItem("text-size");
    } catch {
      // Storage can be blocked. The defaults apply.
    }
  }

  // The colours of the browser's own bars on a phone: --background-top, light and dark. A saved
  // name that is not here counts as the first theme.
  const bars = {
    mono: ["#f9f9f9", "#0d0d0d"],
    sage: ["#f5f5ef", "#141b17"],
    nordic: ["#f1f4f7", "#13191f"],
  };
  const palette =
    colourTheme === "sage" || colourTheme === "nordic" ? colourTheme : "mono";

  const isDark =
    appearance === "dark" ||
    (appearance !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.dataset.palette = palette;
  root.dataset.theme = isDark ? "dark" : "light";
  root.dataset.textSize =
    textSize === "large" || textSize === "extra-large" ? textSize : "standard";

  let bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!bar) {
    bar = document.createElement("meta");
    bar.name = "theme-color";
    document.head.append(bar);
  }
  bar.content = bars[palette][isDark ? 1 : 0]!;
}

export const displayPreferencesScript = `(${applyDisplayPreferences.toString()})()`;
