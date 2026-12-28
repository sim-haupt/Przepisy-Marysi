import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync("src/app/tokens.css", "utf8");
const globals = readFileSync("src/app/globals.css", "utf8");

type Colour = { red: number; green: number; blue: number; alpha: number };

/** "#aabbcc" or "rgb(1 2 3 / 4%)". Anything else is not a colour. */
function parse(value: string): Colour | undefined {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(value);
  if (hex) {
    const [red, green, blue] = hex.slice(1).map((part) => parseInt(part, 16));
    return { red: red!, green: green!, blue: blue!, alpha: 1 };
  }
  const rgb = /^rgb\((\d+) (\d+) (\d+) \/ (\d+)%\)$/.exec(value);
  if (!rgb) return undefined;
  const [red, green, blue, percent] = rgb.slice(1).map(Number);
  return { red: red!, green: green!, blue: blue!, alpha: percent! / 100 };
}

/** Reads the values for one theme, in the order of the file. */
function tokens(isDark: boolean, highContrast: boolean) {
  const [normal, rest] = css.split("@media (prefers-contrast: more)");
  const [more] = rest!.split("@media (min-width");
  const colours: Record<string, Colour> = {};
  const source = highContrast ? normal! + more! : normal!;
  for (const [, selector, body] of source.matchAll(/(:root[^\s{]*) \{([^}]*)\}/g)) {
    if (selector !== ":root" && !(isDark && selector!.includes("dark"))) continue;
    for (const [, name, value] of body!.matchAll(/--([\w-]+): ([^;]+);/g)) {
      const colour = parse(value!);
      if (colour) colours[name!] = colour;
    }
  }
  return colours;
}

/** The tokens that a panel replaces for everything inside it. */
function insidePanel(colours: Record<string, Colour>) {
  const body = /@utility surface-panel \{([^}]*)\}/.exec(globals)![1]!;
  const replaced = [...body.matchAll(/--([\w-]+): var\(--([\w-]+)\);/g)].map(
    ([, name, source]) => [name!, colours[source!]!] as const,
  );
  expect(replaced.length).toBeGreaterThan(0);
  return { ...colours, ...Object.fromEntries(replaced) };
}

function over(top: Colour, behind: Colour): Colour {
  const mix = (a: number, b: number) => a * top.alpha + b * (1 - top.alpha);
  return {
    red: mix(top.red, behind.red),
    green: mix(top.green, behind.green),
    blue: mix(top.blue, behind.blue),
    alpha: 1,
  };
}

function luminance({ red, green, blue }: Colour) {
  const [r, g, b] = [red, green, blue].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(one: Colour, other: Colour) {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}

const WHITE = parse("#ffffff")!;
const BLACK = parse("#000000")!;

/** Text on the plain background and on every surface, one on another as in the app. */
const TEXT = ["text-primary", "text-secondary", "text-muted", "accent-text", "danger"];
const SURFACES = [
  [],
  ["surface-subtle"],
  ["surface-default"],
  ["surface-elevated"],
  ["surface-strong"],
  ["surface-default", "surface-subtle"],
  ["surface-default", "surface-elevated"],
];
/** The footer of a card, also under a pointer, holds no accent and no quiet text. */
const FOOTERS = [
  ["surface-default", "surface-strong"],
  ["surface-elevated", "surface-strong"],
];

const SOLID_TEXT_PAIRS = [
  ["on-accent", "accent-primary"],
  ["on-accent", "accent-hover"],
  ["on-accent", "accent-active"],
  ["accent-text", "accent-soft"],
  ["on-selected", "selected"],
  ["on-danger", "danger"],
  ["on-danger", "danger-hover"],
  ["danger", "danger-soft"],
  ["danger", "danger-soft-hover"],
  ["text-primary", "danger-soft"],
  ["text-primary", "warning-soft"],
  ["text-secondary", "warning-soft"],
  ["accent-text", "warning-soft"],
  ["warning", "warning-soft"],
  ["navigation-text", "navigation-active"],
  ["navigation-icon", "navigation-inactive"],
  ["navigation-text", "navigation-background"],
];

it.each([
  { theme: "light", isDark: false, highContrast: false },
  { theme: "dark", isDark: true, highContrast: false },
  { theme: "light with more contrast", isDark: false, highContrast: true },
  { theme: "dark with more contrast", isDark: true, highContrast: true },
])("$theme: colours meet WCAG AA", ({ isDark, highContrast }) => {
  const page = tokens(isDark, highContrast);
  const tooWeak: string[] = [];
  function check(
    colours: Record<string, Colour>,
    front: string,
    layers: string[],
    base: Colour,
    minimum: number,
    where: string,
  ) {
    const behind = layers.reduce((colour, name) => over(colours[name]!, colour), base);
    const ratio = contrast(over(colours[front]!, behind), behind);
    if (!(ratio >= minimum)) {
      tooWeak.push(`${front} on ${[where, ...layers].join(" + ")}: ${ratio.toFixed(2)}`);
    }
  }

  const bases = ["background-top", "background-middle", "background-bottom"].map(
    (name) => [name, page, page[name]!] as const,
  );
  const panel = ["panel", insidePanel(page), page["surface-solid"]!] as const;
  for (const [where, colours, base] of [...bases, panel]) {
    for (const layers of SURFACES) {
      for (const text of TEXT) check(colours, text, layers, base, 4.5, where);
      check(colours, "text-heading-muted", layers, base, 3, where);
      check(colours, "border-control", layers, base, 3, where);
      check(colours, "accent-primary", layers, base, 3, where);
    }
    for (const layers of FOOTERS) {
      for (const text of ["text-primary", "text-secondary"]) {
        check(colours, text, layers, base, 4.5, where);
      }
    }
  }
  // A photograph can be of any colour.
  for (const [where, photo] of Object.entries({
    "a white photo": WHITE,
    "a black photo": BLACK,
  })) {
    check(page, "text-primary", ["surface-photo"], photo, 4.5, where);
    check(page, "accent-text", ["surface-photo"], photo, 3, where);
  }
  for (const [front, behind] of SOLID_TEXT_PAIRS) {
    check(page, front!, [], page[behind!]!, 4.5, behind!);
  }
  expect(tooWeak).toEqual([]);
});
