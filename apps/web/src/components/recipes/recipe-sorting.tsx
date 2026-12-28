"use client";

import type { RecipeOrder } from "@przepisy/shared";
import { useState } from "react";
import type { RecipeSelection } from "@/lib/recipes";
import { IconButton } from "../ui/button";
import { RadioGroup } from "../ui/choice";
import { BottomSheet } from "../ui/modal";

const ORDER_LABELS: Record<RecipeOrder, string> = {
  newest: "Ostatnio dodane",
  oldest: "Najstarsze",
  name: "Alfabetycznie A–Z",
  "name-reversed": "Alfabetycznie Z–A",
};

const ORDER_OPTIONS = Object.entries(ORDER_LABELS).map(([value, label]) => ({
  value: value as RecipeOrder,
  label,
}));

type RecipeSortingProps = {
  selection: RecipeSelection;
  onChange: (order: RecipeOrder) => void;
};

/** The two arrows beside "Moje przepisy", and the panel with the order of the list. */
export function RecipeSorting({ selection, onChange }: RecipeSortingProps) {
  const [isOpen, setIsOpen] = useState(false);
  const label = `Sortowanie: ${ORDER_LABELS[selection.order]}`;
  return (
    <>
      <IconButton
        icon="order"
        label={label}
        title={label}
        labelHidden
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      />
      <BottomSheet open={isOpen} onClose={() => setIsOpen(false)} title="Sortowanie">
        <RadioGroup
          legend="Kolejność przepisów"
          hint={
            selection.search
              ? "Podczas szukania najlepiej pasujące przepisy są zawsze pierwsze."
              : undefined
          }
          value={selection.order}
          onChange={onChange}
          options={ORDER_OPTIONS}
        />
      </BottomSheet>
    </>
  );
}
