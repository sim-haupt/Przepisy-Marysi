import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync("src/app/tokens.css", "utf8");

/** Reads the colours from the blocks for one theme, in the order of the file. */
function tokens(isDark: boolean, highContrast: boolean) {
  const [normal, more] = css.split("@media (prefers-contrast: more)");
  const source = highContrast ? normal! + more! : normal!;
  const colours: Record<string, string> = {};
  for (const [, selector, body] of source.matchAll(/(:root[^\s{]*) \{([^}]*)\}/g)) {
    if (selector !== ":root" && !(isDark && selector!.includes("dark"))) continue;
    for (const [, name, value] of body!.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)) {
      colours[name!] = value!;
    }
  }
  return colours;
}

function luminance(hex: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

function contrast(one: string, other: string) {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}

const TEXT_PAIRS = [
  ...["background", "surface", "soft", "soft-hover", "paper", "warning-soft"].flatMap(
    (behind) => [
      ["text", behind],
      ["primary", behind],
      ["text-secondary", behind],
    ],
  ),
  ["on-primary", "primary"],
  ["on-primary", "primary-hover"],
  ["on-destructive", "destructive"],
  ["on-destructive", "destructive-hover"],
  ["destructive", "background"],
  ["destructive", "surface"],
  ["text", "destructive-soft"],
  ["destructive", "warning-soft"],
  ["background", "text"],
];

const CONTROL_PAIRS = [
  ["control", "background"],
  ["control", "surface"],
  ["control", "soft"],
  ["destructive", "destructive-soft"],
  ["warning", "warning-soft"],
  ["control", "warning-soft"],
];

it.each([
  { theme: "light", isDark: false, highContrast: false },
  { theme: "dark", isDark: true, highContrast: false },
  { theme: "light with more contrast", isDark: false, highContrast: true },
  { theme: "dark with more contrast", isDark: true, highContrast: true },
])("$theme: colours meet WCAG AA", ({ isDark, highContrast }) => {
  const colours = tokens(isDark, highContrast);
  const tooWeak = (pairs: string[][], minimum: number) =>
    pairs
      .map(([a, b]) => ({
        pair: `${a} on ${b}`,
        ratio: contrast(colours[a!]!, colours[b!]!),
      }))
      .filter(({ ratio }) => !(ratio >= minimum));
  expect(tooWeak(TEXT_PAIRS, 4.5)).toEqual([]);
  expect(tooWeak(CONTROL_PAIRS, 3)).toEqual([]);
});
