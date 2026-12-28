import {
  type Category,
  type CopiedRecipe,
  type EndpointResponse,
  indexCollection,
  type Label,
  type RecipeDetails,
  RECIPES_PER_PAGE,
  type recipesEndpoint,
  searchCollection,
  type SearchIndex,
  type SearchSuggestions,
  suggestFrom,
} from "@przepisy/shared";
import { draftChanges, readKeptRecipes, type RecipeDraft } from "../recipe-drafts";
import { toRecipeInput } from "../recipe-form";
import type { RecipeSelection } from "../recipes";
import { readCopy, type StoredState } from "./copy-database";

/*
 * Answers from the copy on this device, in the same shape as those of the API. Recipes that wait
 * for a connection are part of it, as the user has written them last. Null means that this device
 * has nothing to answer with.
 */

type Copy = {
  recipes: Map<string, CopiedRecipe>;
  state: StoredState;
  index: SearchIndex;
};

/** Kept in memory, because a search asks at every letter. `drafts` is what went into it. */
let loaded: { drafts: number; copy: Promise<Copy | null> } | undefined;

/** After every change of the copy, also by another tab. */
export function forgetLoadedCopy() {
  loaded = undefined;
}

function loadCopy(): Promise<Copy | null> {
  const drafts = draftChanges();
  if (loaded?.drafts !== drafts) {
    // Without IndexedDB, as in some private windows, there is no copy.
    const copy = load().catch(() => {
      forgetLoadedCopy();
      return null;
    });
    loaded = { drafts, copy };
  }
  return loaded.copy;
}

async function load(): Promise<Copy | null> {
  const { recipes: stored, state } = await readCopy();
  if (!state) return null;
  const recipes = new Map(stored.map((recipe) => [recipe.id, recipe]));
  for (const { draft } of readKeptRecipes()) {
    if (!isShown(draft)) continue;
    const saved = recipes.get(draft.recipeId);
    recipes.set(draft.recipeId, {
      ...waitingRecipe(draft, state.categories, saved),
      // Without a date yet, a new recipe is the newest of all.
      createdAt: saved?.createdAt ?? "9999-12-31T00:00:00.000Z",
    });
  }
  const tagIds = new Map(state.tags.map((tag) => [tag.name, tag.id]));
  const index = indexCollection(
    [...recipes.values()].map((recipe) => ({
      ...recipe,
      // A tag that was typed without a connection has no id yet. Its name does for a search.
      tags: recipe.tags.map((name) => ({ id: tagIds.get(name) ?? name, name })),
      ingredients: recipe.ingredientGroups.flatMap(({ ingredients }) =>
        ingredients.map(({ text }) => text),
      ),
    })),
  );
  return { recipes, state, index };
}

/**
 * True for what the user has saved here and nobody has to decide about. When someone else has
 * changed the recipe since, the page shows the saved one, so that both can be compared.
 */
export const isShown = ({ waiting, base }: RecipeDraft) =>
  waiting !== undefined && (waiting.problem === null || base === null);

/** A recipe that waits for a connection, as its page will show it once it is saved. */
export function waitingRecipe(
  { form, recipeId, base }: RecipeDraft,
  categories: Category[],
  saved?: RecipeDetails,
): RecipeDetails {
  const { tags, ingredientGroups, steps, tips, personalNotes, name, categoryIds } =
    toRecipeInput(form);
  return {
    id: recipeId,
    version: base?.version ?? 1,
    name,
    isFavourite: saved?.isFavourite ?? false,
    categoryIds,
    categories: categories
      .filter(({ id }) => categoryIds.includes(id))
      .map((category) => category.name),
    tags,
    ingredientGroups: ingredientGroups.map(({ id = "", name, ingredients }) => ({
      id,
      name,
      ingredients: ingredients.map(({ id = "", text }) => ({ id, text })),
    })),
    steps: steps.map(({ id = "", text }) => ({ id, text })),
    tips,
    personalNotes,
    dishPhoto: form.dishPhoto,
    originalPhotos: form.originalPhotos.flatMap(({ photo }) => photo ?? []),
  };
}

/** True once this device has begun to keep a copy, which only an authorized one can. */
export const hasCopy = async (): Promise<boolean> => (await loadCopy()) !== null;

export async function copyOfRecipes(
  selection: RecipeSelection,
  offset: number,
): Promise<EndpointResponse<typeof recipesEndpoint> | null> {
  const copy = await loadCopy();
  if (!copy) return null;
  const ids = searchCollection(copy.index, selection);
  return {
    total: ids.length,
    recipes: ids
      .slice(offset, offset + RECIPES_PER_PAGE)
      .map((id) => copy.recipes.get(id)!),
  };
}

export async function copyOfSuggestions(text: string): Promise<SearchSuggestions | null> {
  const copy = await loadCopy();
  return copy && suggestFrom(copy.index, text);
}

export const copyOfRecipe = async (id: string): Promise<RecipeDetails | null> =>
  (await loadCopy())?.recipes.get(id) ?? null;

export const copyOfCategories = async (): Promise<Category[] | null> =>
  (await loadCopy())?.state.categories ?? null;

export const copyOfTags = async (): Promise<Label[] | null> =>
  (await loadCopy())?.state.tags ?? null;
