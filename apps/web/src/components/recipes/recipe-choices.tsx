"use client";

import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { useCategories } from "@/lib/labels";
import type { RecipeSelection } from "@/lib/recipes";
import { Button } from "../ui/button";
import { ChipList, FilterChip, ListControl } from "../ui/chips";
import { RadioGroup } from "../ui/choice";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { BottomSheet } from "../ui/modal";

type RecipeChoicesProps = {
  selection: RecipeSelection;
  onChange: (change: Partial<RecipeSelection>) => void;
};

/** Filters and order of the collection. Both apply at once, behind the open sheet. */
export function RecipeChoices({ selection, onChange }: RecipeChoicesProps) {
  const [open, setOpen] = useState<"filters" | "order" | null>(null);
  const close = () => setOpen(null);
  const chosen = selection.categoryIds.length;

  return (
    <div className="flex flex-wrap gap-3">
      <ListControl icon="filter" active={chosen > 0} onClick={() => setOpen("filters")}>
        {chosen > 0 ? `Filtry (${chosen})` : "Filtry"}
      </ListControl>
      <ListControl icon="order" onClick={() => setOpen("order")}>
        Sortowanie
      </ListControl>

      <BottomSheet open={open === "filters"} onClose={close} title="Filtry">
        <CategoryFilter
          selected={selection.categoryIds}
          onChange={(categoryIds) => onChange({ categoryIds })}
        />
        <Button onClick={close}>Pokaż przepisy</Button>
      </BottomSheet>

      <BottomSheet open={open === "order"} onClose={close} title="Sortowanie">
        <RadioGroup
          legend="Kolejność przepisów"
          value={selection.order}
          onChange={(order) => onChange({ order })}
          options={[
            { value: "edited", label: "Ostatnio dodane lub zmienione" },
            { value: "name", label: "Według nazwy", description: "Od A do Ż" },
          ]}
        />
      </BottomSheet>
    </div>
  );
}

function CategoryFilter({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (categoryIds: string[]) => void;
}) {
  const { data, error } = useCategories();
  if (!data) {
    if (error) return <ErrorMessage>{errorMessage(error)}</ErrorMessage>;
    return <LoadingIndicator>Wczytuję kategorie…</LoadingIndicator>;
  }

  // A category without recipes would only lead to an empty list.
  const useful = data.filter(
    ({ id, recipeCount }) => recipeCount > 0 || selected.includes(id),
  );
  if (useful.length === 0) {
    return <p>Żaden przepis nie ma jeszcze kategorii.</p>;
  }
  return (
    <>
      <p>Wybierz jedną lub kilka kategorii.</p>
      <ChipList label="Kategorie">
        {useful.map(({ id, name }) => {
          const isSelected = selected.includes(id);
          return (
            <FilterChip
              key={id}
              selected={isSelected}
              onToggle={() =>
                onChange(
                  isSelected ? selected.filter((item) => item !== id) : [...selected, id],
                )
              }
            >
              {name}
            </FilterChip>
          );
        })}
      </ChipList>
    </>
  );
}
