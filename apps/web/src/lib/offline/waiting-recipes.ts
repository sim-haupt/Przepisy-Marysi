import { categoriesEndpoint, type RecipeDetails } from "@przepisy/shared";
import type { QueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { ApiError } from "../api/client";
import {
  type DraftName,
  readDraft,
  readKeptRecipes,
  type RecipeDraft,
  removeDraft,
  type WaitingProblem,
  writeDraft,
} from "../recipe-drafts";
import { fingerprint, toRecipeInput } from "../recipe-form";
import { saveRecipe, showSavedRecipe } from "../recipes";
import { isUnreachable } from "./online-first";

/*
 * Sends recipes that were saved without a connection. It uses the same request as the form, so the
 * API refuses to overwrite a newer version, to bring back a deleted recipe or to save one twice.
 * Whatever needs a decision stays on the device until the user has opened it.
 */

/** Recipes that are open in a form. The user may be about to change them. */
const open = new Set<DraftName>();

/** Keeps a recipe here while its form is open. Returns a function that lets it go. */
export function holdWaiting(name: DraftName) {
  open.add(name);
  return () => {
    open.delete(name);
  };
}

let isSending = false;

/** Sends what can be sent. True when nothing is left that a later attempt could send. */
export async function sendWaitingRecipes(
  queryClient: QueryClient,
  onSaved: (recipe: RecipeDetails) => void,
): Promise<boolean> {
  if (isSending) return true;
  isSending = true;
  const work = async () => {
    for (const { name, draft } of readKeptRecipes()) {
      if (!draft.waiting || draft.waiting.problem || open.has(name)) continue;
      const result = await send(draft);
      if (result === "later") return false;
      const stored = readDraft(name);
      // The form was opened or something typed while the request was on its way.
      const isSame =
        stored?.waiting && fingerprint(stored.form) === fingerprint(draft.form);
      if (typeof result === "string") {
        if (isSame && !open.has(name)) {
          writeDraft(name, { ...stored, waiting: { ...draft.waiting, problem: result } });
        }
        continue;
      }
      if (isSame) removeDraft(name);
      showSavedRecipe(queryClient, result);
      onSaved(result);
    }
    return true;
  };
  try {
    // Two tabs would send the same recipe at once.
    const locks = navigator.locks as LockManager | undefined;
    return locks ? await locks.request("waiting-recipes", work) : await work();
  } finally {
    isSending = false;
  }
}

async function send(
  draft: RecipeDraft,
): Promise<RecipeDetails | WaitingProblem | "later"> {
  try {
    const recipe = toRecipeInput(draft.form);
    if (recipe.categoryIds.length > 0) {
      // Someone may have deleted a category in the meantime.
      const { categories } = await api.request(categoriesEndpoint);
      const known = new Set(categories.map(({ id }) => id));
      recipe.categoryIds = recipe.categoryIds.filter((id) => known.has(id));
    }
    const result = await saveRecipe({
      id: draft.recipeId,
      recipe,
      base: draft.base,
      allowSimilar: draft.waiting?.allowSimilar ?? false,
    });
    return result.status === "saved" ? result.recipe : result.status;
  } catch (error) {
    const status = error instanceof ApiError ? (error.details.status ?? 0) : 0;
    const isTemporary =
      isUnreachable(error) ||
      status >= 500 ||
      status === 429 ||
      status === 401 ||
      // This page is older than the API. It may have been saved, which a later attempt finds out.
      (error instanceof ApiError && error.code === "INVALID_RESPONSE");
    return isTemporary ? "later" : "refused";
  }
}
