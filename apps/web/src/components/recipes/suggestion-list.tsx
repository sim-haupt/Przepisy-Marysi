import { useEffect } from "react";
import { Icon, type IconName } from "../ui/icon";

export type Suggestion = {
  kind: "recipe" | "ingredient" | "tag";
  id: string;
  name: string;
};

const GROUPS: { kind: Suggestion["kind"]; title: string; icon: IconName }[] = [
  { kind: "recipe", title: "Przepisy", icon: "recipe" },
  { kind: "ingredient", title: "Składniki", icon: "search" },
  { kind: "tag", title: "Tagi", icon: "tag" },
];

export const suggestionId = (listId: string, index: number) => `${listId}-${index}`;

type SuggestionListProps = {
  id: string;
  /** In the order of the groups. */
  suggestions: Suggestion[];
  /** The index of the one marked with the arrow keys, or -1. */
  active: number;
  onChoose: (suggestion: Suggestion) => void;
};

/** The suggestions of the search in their groups. The focus stays in the search field. */
export function SuggestionList({
  id,
  suggestions,
  active,
  onChoose,
}: SuggestionListProps) {
  useEffect(() => {
    if (active < 0) return;
    const option = document.getElementById(suggestionId(id, active));
    option?.scrollIntoView?.({ block: "nearest" });
  }, [id, active]);

  return (
    <div
      id={id}
      role="listbox"
      aria-label="Podpowiedzi"
      className="flex min-h-0 flex-col gap-1 overflow-y-auto overscroll-contain p-2"
    >
      {GROUPS.map(({ kind, title, icon }) => {
        const items = suggestions.flatMap((suggestion, index) =>
          suggestion.kind === kind ? { suggestion, index } : [],
        );
        if (items.length === 0) return null;
        return (
          <div key={kind} role="group" aria-labelledby={`${id}-${kind}`}>
            <div
              id={`${id}-${kind}`}
              role="presentation"
              className="px-3 pt-2 pb-1 text-small text-ink-secondary"
            >
              {title}
            </div>
            {items.map(({ suggestion, index }) => (
              <button
                key={suggestion.id}
                id={suggestionId(id, index)}
                type="button"
                role="option"
                aria-selected={index === active}
                tabIndex={-1}
                // Keeps the focus, so that the list does not close before the press counts.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onChoose(suggestion)}
                className="flex min-h-13 w-full cursor-pointer items-center gap-3 rounded-small px-3 py-2 text-left hover:bg-surface-hover aria-selected:bg-surface-hover aria-selected:outline-3 aria-selected:-outline-offset-3 aria-selected:outline-accent"
              >
                <span className="text-ink-muted">
                  <Icon name={icon} />
                </span>
                <span className="min-w-0">{suggestion.name}</span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
