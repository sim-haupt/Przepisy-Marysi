"use client";

import { useId } from "react";
import { COLOUR_THEMES, type ColourTheme } from "@/lib/colour-themes";
import { Icon } from "./icon";

type ColourThemePickerProps = {
  legend: string;
  value: ColourTheme;
  onChange: (value: ColourTheme) => void;
};

/** Every colour theme as a small picture of the app, in its own colours. */
export function ColourThemePicker({ legend, value, onChange }: ColourThemePickerProps) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-control font-medium">{legend}</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-3">
        {COLOUR_THEMES.map((theme) => (
          <label
            key={theme.value}
            className="relative flex cursor-pointer flex-col gap-2.5 rounded-tile surface-card p-2 pb-3 transition-colors hover:bg-surface-card-hover has-checked:outline-3 has-checked:outline-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name={name}
              value={theme.value}
              checked={theme.value === value}
              onChange={() => onChange(theme.value)}
              className="peer sr-only"
            />
            <Preview theme={theme.value} />
            <span className="px-1 text-center leading-tight peer-checked:font-medium">
              {theme.label}
            </span>
            <span className="invisible absolute top-4 right-4 flex size-7 items-center justify-center rounded-full bg-accent text-on-accent peer-checked:visible">
              <Icon name="check" size="small" />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** `data-palette` gives this part of the page the colours of the theme, light or dark as now. */
function Preview({ theme }: { theme: ColourTheme }) {
  return (
    <span
      aria-hidden
      data-palette={theme}
      className="flex h-26 flex-col justify-between rounded-small bg-linear-to-b from-background-top to-background-bottom p-2.5"
    >
      <span className="flex gap-1.5">
        <span className="h-4 w-10 rounded-full bg-accent" />
        <span className="h-4 w-7 rounded-full bg-secondary" />
      </span>
      <span className="flex h-6 items-center rounded-small bg-surface-panel px-2">
        <span className="h-2 w-3/5 rounded-full bg-accent-soft" />
      </span>
      <span className="flex h-5 items-center gap-2 rounded-full bg-navigation px-1">
        <span className="h-3 w-8 rounded-full bg-navigation-active" />
        <span className="size-1.5 rounded-full bg-navigation-text" />
        <span className="size-1.5 rounded-full bg-navigation-text" />
      </span>
    </span>
  );
}
