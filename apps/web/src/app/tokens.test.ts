import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { applyDisplayPreferences } from "@/lib/apply-display-preferences";
import { COLOUR_THEMES, type ColourTheme } from "@/lib/colour-themes";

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

type Look = { palette: ColourTheme; isDark: boolean; highContrast: boolean };

/** The values on <html> for one look, as the cascade gives them. */
function tokens({ palette, isDark, highContrast }: Look) {
  const [normal, more] = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("@media (min-width")[0]!
    .split("@media (prefers-contrast: more)");
  document.documentElement.dataset.palette = palette;
  document.documentElement.dataset.theme = isDark ? "dark" : "light";

  const rules: { weight: number; body: string }[] = [];
  for (const source of highContrast ? [normal!, more!] : [normal!]) {
    for (const [, selectors, body] of source.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
      const weights = selectors!
        .split(",")
        .map((selector) => selector.trim())
        .filter((selector) => document.documentElement.matches(selector))
        .map((selector) => (selector.match(/\[|:/g) ?? []).length);
      if (weights.length > 0) rules.push({ weight: Math.max(...weights), body: body! });
    }
  }
  const colours: Record<string, Colour> = {};
  // Sorting keeps the order of the file among equal weights.
  for (const { body } of rules.sort((a, b) => a.weight - b.weight)) {
    for (const [, name, value] of body.matchAll(/--([\w-]+): ([^;]+);/g)) {
      const colour = parse(value!);
      if (colour) colours[name!] = colour;
    }
  }
  return colours;
}

/** The tokens that a surface replaces for everything inside it. */
function insideSurface(colours: Record<string, Colour>) {
  const body = /@utility inset-colours \{([\s\S]*?)\n\}/.exec(globals)![1]!;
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

/** Text that can lie on the background and on every surface. */
const TEXT = ["text-primary", "text-secondary", "text-muted", "accent-text", "danger"];
const SURFACES = [
  "surface-card",
  "surface-card-hover",
  "surface-control",
  "surface-control-hover",
  "surface-subtle",
  "surface-field",
  "surface-hover",
];

const SOLID_PAIRS = [
  ["text-primary", "surface-control-active"],
  ["on-accent", "accent-primary"],
  ["on-accent", "accent-hover"],
  ["on-accent", "accent-active"],
  ["accent-text", "accent-soft"],
  ["text-primary", "accent-soft"],
  ["text-secondary", "accent-soft"],
  ["on-secondary", "secondary"],
  ["on-danger", "danger"],
  ["on-danger", "danger-hover"],
  ["danger", "danger-soft"],
  ["danger", "danger-soft-hover"],
  ["text-primary", "danger-soft"],
  ["text-primary", "warning-soft"],
  ["text-secondary", "warning-soft"],
  ["accent-text", "warning-soft"],
  ["warning", "warning-soft"],
  ["text-primary", "surface-photo"],
  ["text-primary", "surface-photo-hover"],
  ["navigation-text", "navigation-background"],
  ["navigation-active-text", "navigation-active"],
];

/** Shapes that have to be recognizable. */
const SHAPES = [
  ["navigation-active", "navigation-background"],
  ["favourite", "surface-photo"],
  ["favourite", "surface-photo-hover"],
  ["favourite", "surface-control"],
  ["favourite", "surface-control-hover"],
];

const LOOKS = COLOUR_THEMES.flatMap(({ value }) =>
  [false, true].flatMap((isDark) =>
    [false, true].map((highContrast) => ({ palette: value, isDark, highContrast })),
  ),
);

it.each(LOOKS)(
  "$palette, dark: $isDark, more contrast: $highContrast: colours meet WCAG AA",
  (look) => {
    const page = tokens(look);
    const tooWeak: string[] = [];
    function check(
      colours: Record<string, Colour>,
      front: string,
      behind: Colour,
      minimum: number,
      where: string,
    ) {
      const ratio = contrast(over(colours[front]!, behind), behind);
      if (!(ratio >= minimum)) {
        tooWeak.push(`${front} on ${where}: ${ratio.toFixed(2)}, not ${minimum}`);
      }
    }

    const inside = insideSurface(page);
    for (const [where, colours, base] of [
      ["the top", page, page["background-top"]!],
      ["the bottom", page, page["background-bottom"]!],
      ["a card", inside, page["surface-card"]!],
      ["a panel", inside, page["surface-panel"]!],
      ["a card in a panel", inside, page["inset-card"]!],
    ] as const) {
      for (const surface of [null, ...SURFACES]) {
        const behind = surface ? over(colours[surface]!, base) : base;
        const place = surface ? `${surface} on ${where}` : where;
        for (const text of TEXT) check(colours, text, behind, 4.5, place);
        for (const shape of ["border-control", "accent-primary"]) {
          check(colours, shape, behind, 3, place);
        }
      }
      check(colours, "text-heading-muted", base, 3, where);
    }
    for (const [front, behind] of SOLID_PAIRS) {
      check(page, front!, page[behind!]!, 4.5, behind!);
    }
    for (const [front, behind] of SHAPES) check(page, front!, page[behind!]!, 3, behind!);
    expect(tooWeak).toEqual([]);
  },
);

it.each(LOOKS)("the bars of the browser continue the background: $palette", (look) => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  applyDisplayPreferences({
    colourTheme: look.palette,
    appearance: look.isDark ? "dark" : "light",
    textSize: "standard",
  });
  const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
  expect(parse(bar.content)).toEqual(tokens(look)["background-top"]);
});

it("every colour theme has the same names, light and dark", () => {
  const blocks = [...css.matchAll(/data-palette="\w+"\] \{([^}]*)\}/g)].map(([, body]) =>
    [...body!.matchAll(/--([\w-]+):/g)].map(([, name]) => name),
  );
  expect(blocks).toHaveLength(COLOUR_THEMES.length * 2);
  for (const names of blocks) expect(names).toEqual(blocks[0]);
});
