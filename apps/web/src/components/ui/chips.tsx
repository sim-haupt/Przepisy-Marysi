import type { ReactNode } from "react";
import { IconButton } from "./button";
import { Icon, type IconName } from "./icon";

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

/** Something to add with one press, such as an existing tag while a new one is typed. */
export function SuggestionChip({
  children,
  onChoose,
}: {
  children: ReactNode;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onChoose}
      className="inline-flex min-h-12 max-w-full cursor-pointer items-center gap-2 rounded-full border-2 border-control bg-surface py-2 pr-5 pl-4 text-left text-label font-bold transition-colors hover:bg-soft"
    >
      <span className="text-primary">
        <Icon name="add" size="small" />
      </span>
      <span className="min-w-0">{children}</span>
    </button>
  );
}

type ListControlProps = {
  icon: IconName;
  children: ReactNode;
  /** Something other than the usual is chosen. Say so in the label too: "Filtry (2)". */
  active?: boolean;
  onClick: () => void;
};

/** Opens the choices that belong to a list. Quieter than a button. */
export function ListControl({ icon, children, active, onClick }: ListControlProps) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className={`inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full border-2 px-4 py-2 text-label font-bold transition-colors hover:bg-soft ${active ? "border-primary bg-soft text-primary" : "border-control bg-surface"}`}
    >
      <Icon name={icon} />
      {children}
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
      className={`inline-flex max-w-full items-center rounded-full bg-soft text-label ${onRemove ? "min-h-12 pl-5" : "px-4 py-1.5"}`}
    >
      <span className="min-w-0">{children}</span>
      {onRemove && (
        <IconButton icon="close" label={removeLabel} labelHidden onClick={onRemove} />
      )}
    </span>
  );
}
