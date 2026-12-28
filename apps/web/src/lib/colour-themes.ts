/** The colour themes. Their colours are the blocks with the same `data-palette` in tokens.css. */
export const COLOUR_THEMES = [
  { value: "sage", label: "Naturalna zieleń" },
  { value: "nordic", label: "Skandynawski błękit" },
] as const;

export type ColourTheme = (typeof COLOUR_THEMES)[number]["value"];
