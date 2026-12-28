"use client";

import type { Label, RecipeOrder } from "@przepisy/shared";
import { type ReactNode, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { useCategories, useTags } from "@/lib/labels";
import type { RecipeSelection } from "@/lib/recipes";
import { recipeCountText } from "../labels/label-texts";
import { Button } from "../ui/button";
import { ChipList, FilterChip, ListControl } from "../ui/chips";
import { RadioGroup, Switch } from "../ui/choice";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { BottomSheet } from "../ui/modal";

export const ORDER_LABELS: Record<RecipeOrder, string> = {
  newest: "Ostatnio dodane",
  oldest: "Najstarsze",
  name: "Alfabetycznie A–Z",
  "name-reversed": "Alfabetycznie Z–A",
};

const ORDER_OPTIONS = Object.entries(ORDER_LABELS).map(([value, label]) => ({
  value: value as RecipeOrder,
  label,
}));

export const NO_FILTERS = { categoryIds: [], tagIds: [], onlyFavourites: false };

export const countFilters = (selection: RecipeSelection) =>
  selection.categoryIds.length +
  selection.tagIds.length +
  (selection.onlyFavourites ? 1 : 0);

type RecipeChoicesProps = {
  selection: RecipeSelection;
  onChange: (change: Partial<RecipeSelection>) => void;
  /** How many recipes match, or undefined while that is being counted. */
  total: number | undefined;
};

/** Filters and order of the collection. Both apply at once, behind the open window. */
export function RecipeChoices({ selection, onChange, total }: RecipeChoicesProps) {
  const [open, setOpen] = useState<"filters" | "order" | null>(null);
  const close = () => setOpen(null);
  const chosen = countFilters(selection);

  return (
    <div className="flex flex-wrap gap-3">
      <ListControl icon="filter" active={chosen > 0} onClick={() => setOpen("filters")}>
        {chosen > 0 ? `Filtry (${chosen})` : "Filtry"}
      </ListControl>
      <ListControl icon="order" onClick={() => setOpen("order")}>
        Sortowanie
      </ListControl>

      <BottomSheet open={open === "filters"} onClose={close} title="Filtry">
        <div className="-mx-3">
          <Switch
            label="Tylko ulubione"
            checked={selection.onlyFavourites}
            onChange={({ target }) => onChange({ onlyFavourites: target.checked })}
          />
        </div>
        <CategoryFilter
          selected={selection.categoryIds}
          onChange={(categoryIds) => onChange({ categoryIds })}
        />
        <TagFilter
          selected={selection.tagIds}
          onChange={(tagIds) => onChange({ tagIds })}
        />
        {/* Always in view, however many tags there are. */}
        <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-wrap gap-3 border-t border-border bg-surface px-6 py-4 *:grow *:basis-52">
          <Button onClick={close}>
            {total === undefined
              ? "Pokaż przepisy"
              : `Pokaż ${total === 0 ? "0 przepisów" : recipeCountText(total)}`}
          </Button>
          {chosen > 0 && (
            <Button variant="secondary" onClick={() => onChange(NO_FILTERS)}>
              Wyczyść filtry
            </Button>
          )}
        </div>
        <p role="status" className="sr-only">
          {total !== undefined && recipeCountText(total)}
        </p>
      </BottomSheet>

      <BottomSheet open={open === "order"} onClose={close} title="Sortowanie">
        <RadioGroup
          legend="Kolejność przepisów"
          hint={
            selection.search
              ? "Podczas szukania najlepiej pasujące przepisy są zawsze pierwsze."
              : undefined
          }
          value={selection.order}
          onChange={(order) => onChange({ order })}
          options={ORDER_OPTIONS}
        />
      </BottomSheet>
    </div>
  );
}

type LabelFilterProps = { selected: string[]; onChange: (ids: string[]) => void };

function CategoryFilter(props: LabelFilterProps) {
  const { data, error } = useCategories();
  // A category without recipes would only lead to an empty list.
  const useful = data?.filter(
    ({ id, recipeCount }) => recipeCount > 0 || props.selected.includes(id),
  );
  return (
    <LabelFilter
      {...props}
      title="Kategorie"
      labels={useful}
      error={error}
      none="Żaden przepis nie ma jeszcze kategorii."
    />
  );
}

function TagFilter(props: LabelFilterProps) {
  const { data, error } = useTags();
  return (
    <LabelFilter
      {...props}
      title="Tagi"
      labels={data}
      error={error}
      none="Nie masz jeszcze tagów."
    />
  );
}

function LabelFilter({
  title,
  labels,
  error,
  none,
  selected,
  onChange,
}: LabelFilterProps & {
  title: string;
  labels: Label[] | undefined;
  error: Error | null;
  none: string;
}) {
  let content: ReactNode;
  if (!labels) {
    content = error ? (
      <ErrorMessage>{errorMessage(error)}</ErrorMessage>
    ) : (
      <LoadingIndicator>Wczytuję…</LoadingIndicator>
    );
  } else if (labels.length === 0) {
    content = <p>{none}</p>;
  } else {
    content = (
      <ChipList label={title}>
        {labels.map(({ id, name }) => {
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
    );
  }
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-label font-bold">{title}</h3>
      {content}
    </section>
  );
}
