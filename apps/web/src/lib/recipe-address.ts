import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { ALL_RECIPES, type RecipeSelection } from "./recipes";

/** The address of the collection remembers the search, so the way back finds it again. */
export function useSelectionFromAddress(): RecipeSelection {
  const params = useSearchParams();
  return {
    ...ALL_RECIPES,
    search: (params.get("szukaj") ?? "").trim().slice(0, 200),
    categoryIds: params
      .getAll("kategoria")
      .filter((id) => z.uuid().safeParse(id).success),
    order: params.get("kolejnosc") === "nazwa" ? "name" : "edited",
  };
}

/** Replaces the current entry in the browser history: every letter is not a new page. */
export function putSelectionIntoAddress({ search, categoryIds, order }: RecipeSelection) {
  const params = new URLSearchParams();
  if (search) params.set("szukaj", search);
  categoryIds.forEach((id) => params.append("kategoria", id));
  if (order === "name") params.set("kolejnosc", "nazwa");
  const query = params.toString();
  window.history.replaceState(null, "", query ? `/?${query}` : "/");
}
