"use client";

import type { Label } from "@przepisy/shared";
import { useRef } from "react";
import type { RecipeSelection } from "@/lib/recipes";
import { Button } from "../ui/button";
import { ChipList, TagChip } from "../ui/chips";
import { NO_FILTERS } from "./recipe-choices";

type ChosenFiltersProps = {
  selection: RecipeSelection;
  /** The chosen ones, once their names are known. Categories have their own row. */
  tags: Label[];
  onChange: (change: Partial<RecipeSelection>) => void;
};

/** The chosen tags and "Tylko ulubione" above the list, each with an X that takes it away. */
export function ChosenFilters({ selection, tags, onChange }: ChosenFiltersProps) {
  const area = useRef<HTMLDivElement>(null);

  function remove(change: Partial<RecipeSelection>) {
    onChange(change);
    // The pressed button disappears.
    area.current?.focus({ preventScroll: true });
  }

  const chips = [
    ...(selection.onlyFavourites
      ? [{ id: "favourites", name: "Tylko ulubione", change: { onlyFavourites: false } }]
      : []),
    ...tags.map(({ id, name }) => ({
      id,
      name,
      change: { tagIds: selection.tagIds.filter((other) => other !== id) },
    })),
  ];

  return (
    <div
      ref={area}
      role="group"
      aria-label="Wybrane filtry"
      tabIndex={-1}
      className="outline-none"
    >
      {chips.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <ChipList label="Wybrane filtry">
            {chips.map(({ id, name, change }) => (
              <TagChip
                key={id}
                removeLabel={`Usuń filtr ${name}`}
                onRemove={() => remove(change)}
              >
                {name}
              </TagChip>
            ))}
          </ChipList>
          <Button variant="text" onClick={() => remove(NO_FILTERS)}>
            Wyczyść filtry
          </Button>
        </div>
      )}
    </div>
  );
}
