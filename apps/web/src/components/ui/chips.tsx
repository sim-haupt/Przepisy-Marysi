import type { ReactNode } from "react";
import { IconButton } from "./button";
import { Icon } from "./icon";

const CHIP =
  "inline-flex min-h-12 max-w-full cursor-pointer items-center gap-2 rounded-full px-5 py-2 text-left text-chip transition-colors";

const CHOICE = `${CHIP} surface-default hover:bg-surface-elevated active:bg-surface-strong aria-pressed:border-selected aria-pressed:bg-selected aria-pressed:text-on-selected`;

/** Keeps chips in a list, so that screen readers announce how many there are. */
export function ChipList({ label, children }: { label: string; children: ReactNode[] }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2.5">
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

/** Switches one of several choices on or off. A check mark shows that more can be chosen. */
export function FilterChip({ children, selected, onToggle }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={`${CHOICE} ${selected ? "pl-4" : ""}`}
    >
      {selected && <Icon name="check" size="small" />}
      <span className="min-w-0">{children}</span>
    </button>
  );
}

/** One of a row of chips above a list, of which one is chosen. */
export function TabChip({ children, selected, onToggle }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={`${CHOICE} whitespace-nowrap focus-visible:-outline-offset-2`}
    >
      {children}
    </button>
  );
}

/** Something to add with one press, such as an existing tag while a new one is typed. */
export function SuggestionChip({
  children,
  onChoose,
}: {
  children: ReactNode;
  onChoose: () => void;
}) {
  return (
    <button type="button" onClick={onChoose} className={`${CHOICE} pl-4`}>
      <span className="text-accent-text">
        <Icon name="add" size="small" />
      </span>
      <span className="min-w-0">{children}</span>
    </button>
  );
}

type TagChipProps = {
  children: string;
  /** Adds a button that takes the chip away. */
  onRemove?: () => void;
  /** What that button does, for screen readers. */
  removeLabel?: string;
};

/** A tag that the user wrote, or a chosen filter. */
export function TagChip({
  children,
  onRemove,
  removeLabel = `Usuń tag ${children}`,
}: TagChipProps) {
  return (
    <span
      className={`inline-flex max-w-full items-center rounded-full bg-accent-soft text-chip text-accent-text ${onRemove ? "min-h-12 pl-5" : "px-4 py-1.5"}`}
    >
      <span className="min-w-0">{children}</span>
      {onRemove && (
        <IconButton icon="close" label={removeLabel} labelHidden onClick={onRemove} />
      )}
    </span>
  );
}
