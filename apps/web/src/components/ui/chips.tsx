import type { ReactNode } from "react";
import { IconButton } from "./button";
import { CategoryEmoji } from "./category-emoji";
import { Icon } from "./icon";

const CHIP =
  "inline-flex min-h-12 max-w-full cursor-pointer items-center gap-2 rounded-full px-5 py-2 text-left text-chip transition-colors";

const CHOICE = `${CHIP} surface-control hover:bg-surface-control-hover active:bg-surface-control-active aria-pressed:bg-accent aria-pressed:text-on-accent`;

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
  /** A small decoration before the text. */
  picture?: ReactNode;
  selected: boolean;
  onToggle: () => void;
};

/** Switches one of several choices on or off. A check mark shows that more can be chosen. */
export function FilterChip({ children, picture, selected, onToggle }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={`${CHOICE} ${selected || picture ? "pl-4" : ""}`}
    >
      {selected && <Icon name="check" size="small" />}
      {picture}
      <span className="min-w-0">{children}</span>
    </button>
  );
}

/** One of a row of chips above a list, of which one is chosen. */
export function TabChip({ children, picture, selected, onToggle }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={`${CHOICE} whitespace-nowrap focus-visible:-outline-offset-2 ${picture ? "pl-4" : ""}`}
    >
      {picture}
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
      className={`inline-flex max-w-full items-center rounded-full text-chip ${onRemove ? "min-h-12 bg-accent-soft pl-5 text-accent-text" : "bg-surface-control px-4 py-1"}`}
    >
      <span className="min-w-0">{children}</span>
      {onRemove && (
        <IconButton icon="close" label={removeLabel} labelHidden onClick={onRemove} />
      )}
    </span>
  );
}

/** The category of a recipe on its own page, with its emoji. */
export function CategoryPill({ children }: { children: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-accent-soft py-1 pr-4 pl-3 text-chip">
      <CategoryEmoji name={children} size="small" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}
