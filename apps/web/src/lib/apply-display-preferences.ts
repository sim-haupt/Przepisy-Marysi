export type DisplayPreferences = {
  appearance: "light" | "dark" | "system";
  textSize: "standard" | "large" | "extra-large";
};

/**
 * Puts the saved appearance and text size on <html>. Without an argument it reads them from
 * the browser's storage.
 *
 * This function is also copied into the page as text, to run before anything is drawn. It
 * must not use anything from outside its own body.
 */
export function applyDisplayPreferences(preferences?: DisplayPreferences) {
  let appearance: string | null = null;
  let textSize: string | null = null;
  if (preferences) {
    ({ appearance, textSize } = preferences);
  } else {
    try {
      appearance = localStorage.getItem("appearance");
      textSize = localStorage.getItem("text-size");
    } catch {
      // Storage can be blocked. The defaults apply.
    }
  }

  const isDark =
    appearance === "dark" ||
    (appearance !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.dataset.theme = isDark ? "dark" : "light";
  root.dataset.textSize =
    textSize === "large" || textSize === "extra-large" ? textSize : "standard";

  // The colour of the browser's own bars on a phone. Same values as --background-top.
  let bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!bar) {
    bar = document.createElement("meta");
    bar.name = "theme-color";
    document.head.append(bar);
  }
  bar.content = isDark ? "#171e25" : "#dce3ea";
}

export const displayPreferencesScript = `(${applyDisplayPreferences.toString()})()`;
