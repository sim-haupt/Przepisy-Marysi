import { type RecipeOrder, recipeOrderSchema } from "@przepisy/shared";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "recipe-order";
const DEFAULT: RecipeOrder = "newest";

const listeners = new Set<() => void>();
let current: RecipeOrder | undefined;

function read(): RecipeOrder {
  try {
    return recipeOrderSchema.catch(DEFAULT).parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT;
  }
}

/** Applies and remembers the order of the collection on this device. */
export function setRecipeOrder(order: RecipeOrder) {
  try {
    localStorage.setItem(STORAGE_KEY, order);
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
  current = order;
  listeners.forEach((listener) => listener());
}

/** The order that the user has chosen last. */
export function useRecipeOrder(): RecipeOrder {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (current ??= read()),
    () => DEFAULT,
  );
}
