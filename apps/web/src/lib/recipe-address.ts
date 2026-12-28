import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { useRecipeOrder } from "./recipe-order";
import { ALL_RECIPES, type RecipeSelection } from "./recipes";

/**
 * What the collection shows. The address holds the search and the filters, so the way back
 * finds them again. The order is a habit of the user and is remembered on the device.
 */
export function useCollectionSelection(): RecipeSelection {
  const params = useSearchParams();
  const order = useRecipeOrder();
  const ids = (name: string) =>
    params.getAll(name).filter((id) => z.uuid().safeParse(id).success);
  return {
    ...ALL_RECIPES,
    search: (params.get("szukaj") ?? "").trim().slice(0, 200),
    categoryIds: ids("kategoria"),
    tagIds: ids("tag"),
    onlyFavourites: params.get("ulubione") === "tak",
    order,
  };
}

/** The address at which the collection shows this search and these filters. */
export function selectionAddress(selection: Omit<RecipeSelection, "order">) {
  const params = new URLSearchParams();
  if (selection.search) params.set("szukaj", selection.search);
  selection.categoryIds.forEach((id) => params.append("kategoria", id));
  selection.tagIds.forEach((id) => params.append("tag", id));
  if (selection.onlyFavourites) params.set("ulubione", "tak");
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

/** Replaces the current entry in the browser history: every letter is not a new page. */
export function putSelectionIntoAddress(selection: RecipeSelection) {
  window.history.replaceState(null, "", selectionAddress(selection));
}
