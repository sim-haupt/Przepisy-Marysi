"use client";

import type { Direction, Line, LineKind } from "@/lib/recipe-form";
import type { ReactNode } from "react";
import { DOUBT_AREA } from "../import/doubt-note";
import { IconButton } from "../../ui/button";
import { TextArea } from "../../ui/field";
import { Icon } from "../../ui/icon";

const TEXTS = {
  ingredient: { label: "Składnik", remove: "Usuń składnik" },
  step: { label: "Krok", remove: "Usuń krok" },
} satisfies Record<LineKind, object>;

type LineListProps = {
  kind: LineKind;
  lines: Line[];
  errors?: Record<string, string>;
  /** Number of the first line, when others are above this list. */
  start?: number;
  /** Shows the buttons that move a line. */
  isOrdering: boolean;
  /** Tells whether a line can move. False at both ends of the whole list. */
  canMove: (id: string, direction: Direction) => boolean;
  onEdit: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: Direction) => void;
  /** Explains what is uncertain in a line, below its field. */
  doubts?: (id: string) => { notes: ReactNode; hasOpen: boolean } | null;
};

/** The ingredients of one group, or the preparation steps. Each is one text field. */
export function LineList({
  kind,
  lines,
  errors,
  start = 1,
  isOrdering,
  canMove,
  onEdit,
  onRemove,
  onMove,
  doubts,
}: LineListProps) {
  const { label, remove } = TEXTS[kind];
  const List = kind === "step" ? "ol" : "ul";
  return (
    <List className={`flex flex-col ${kind === "step" ? "gap-6" : "gap-3"}`}>
      {lines.map(({ id, text }, index) => {
        const name = `${label} ${start + index}`;
        // Tells the buttons of the lines apart for screen readers.
        const what = text.trim().slice(0, 60) || name;
        const doubt = doubts?.(id);
        return (
          <li key={id} data-line={id} className={doubt?.hasOpen ? DOUBT_AREA : undefined}>
            <TextArea
              label={name}
              labelHidden={kind === "ingredient"}
              compact={kind === "ingredient"}
              enterKeyHint={kind === "ingredient" ? "next" : undefined}
              value={text}
              error={errors?.[id]}
              onChange={(event) => onEdit(id, event.target.value)}
              corner={
                <IconButton
                  icon="close"
                  label={`${remove}: ${what}`}
                  labelHidden
                  onClick={() => onRemove(id)}
                />
              }
            />
            {doubt && <div className="mt-3">{doubt.notes}</div>}
            {isOrdering && (
              <div className="mt-1">
                <MoveButtons
                  what={what}
                  canMove={(direction) => canMove(id, direction)}
                  onMove={(direction) => onMove(id, direction)}
                />
              </div>
            )}
          </li>
        );
      })}
    </List>
  );
}

/** Two buttons that move something in a list. `what` names it for screen readers. */
export function MoveButtons({
  what,
  canMove,
  onMove,
}: {
  what: string;
  canMove: (direction: Direction) => boolean;
  onMove: (direction: Direction) => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-4">
      {(["up", "down"] as const).map((direction) => (
        <MoveButton
          key={direction}
          direction={direction}
          what={what}
          enabled={canMove(direction)}
          onClick={() => onMove(direction)}
        />
      ))}
    </div>
  );
}

function MoveButton({
  direction,
  what,
  enabled,
  onClick,
}: {
  direction: Direction;
  what: string;
  enabled: boolean;
  onClick: () => void;
}) {
  const label = direction === "up" ? "Przenieś wyżej" : "Przenieś niżej";
  return (
    <button
      type="button"
      data-move={direction}
      aria-label={`${label}: ${what}`}
      // Not `disabled`, because a line that has reached the end would lose the focus.
      aria-disabled={!enabled}
      onClick={() => enabled && onClick()}
      className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-control px-3 py-2 text-control font-medium text-accent-text transition-colors hover:bg-surface-elevated aria-disabled:cursor-not-allowed aria-disabled:bg-transparent aria-disabled:font-normal aria-disabled:text-ink-secondary"
    >
      <Icon name={direction} />
      {label}
    </button>
  );
}
