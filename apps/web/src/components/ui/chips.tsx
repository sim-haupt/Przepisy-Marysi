import type { ReactNode } from "react";
import { IconButton } from "./button";
import { Icon } from "./icon";

/** Keeps chips in a list, so that screen readers announce how many there are. */
export function ChipList({ label, children }: { label: string; children: ReactNode[] }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-3">
      {children.map((chip, index) => (
        <li key={index} className="max-w-full">
          {chip}
        </li>
      ))}
    </ul>
  );
}

type FilterChipProps = {
  children: ReactNode;
  selected: boolean;
  onToggle: () => void;
};

/** Switches one filter on or off. A check mark shows the state, not only the colour. */
export function FilterChip({ children, selected, onToggle }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className="inline-flex min-h-12 max-w-full cursor-pointer items-center gap-2 rounded-full border-2 border-control bg-surface px-5 py-2 text-left text-label font-bold transition-colors hover:bg-soft aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary"
    >
      {selected && <Icon name="check" size="small" />}
      <span className="min-w-0">{children}</span>
    </button>
  );
}

type TagChipProps = {
  children: string;
  /** Adds a button that removes the tag from the recipe. */
  onRemove?: () => void;
};

/** A tag that the user wrote. */
export function TagChip({ children, onRemove }: TagChipProps) {
  return (
    <span
      className={`inline-flex max-w-full items-center rounded-full bg-soft text-label ${onRemove ? "min-h-12 pl-5" : "px-4 py-1.5"}`}
    >
      <span className="min-w-0">{children}</span>
      {onRemove && (
        <IconButton
          icon="close"
          label={`Usuń etykietę ${children}`}
          labelHidden
          onClick={onRemove}
        />
      )}
    </span>
  );
}
