import {
  type Category,
  categoriesEndpoint,
  createRecipeEndpoint,
  type EndpointResponse,
  favouriteEndpoint,
  type RecipeDetails,
  recipeEndpoint,
  type RecipeInput,
  type RecipeOrder,
  recipesEndpoint,
  renewPhotosEndpoint,
  type RecipeSummary,
  suggestionsEndpoint,
  updateRecipeEndpoint,
} from "@przepisy/shared";
import {
  type InfiniteData,
  keepPreviousData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./api";
import { isRefusedWith } from "./api/client";
import {
  copyOfRecipe,
  copyOfRecipes,
  copyOfSuggestions,
  isShown,
  waitingRecipe,
} from "./offline/collection-copy";
import { checkConnection, getConnection } from "./offline/connection";
import { isUnreachable, onlineFirst } from "./offline/online-first";
import {
  readDraft,
  type RecipeDraft,
  useDrafts,
  waitingDraftName,
} from "./recipe-drafts";
import { fingerprint, formFromRecipe, isSameText, toRecipeInput } from "./recipe-form";

export type RecipeSelection = {
  search: string;
  /** Recipes in any of these categories. */
  categoryIds: string[];
  /** And with any of these tags. */
  tagIds: string[];
  order: RecipeOrder;
  onlyFavourites: boolean;
};

export const ALL_RECIPES: RecipeSelection = {
  search: "",
  categoryIds: [],
  tagIds: [],
  order: "newest",
  onlyFavourites: false,
};

type RecipePages = InfiniteData<EndpointResponse<typeof recipesEndpoint>, number>;

const LISTS_KEY = ["recipes"];
const listKey = (selection: RecipeSelection) => [...LISTS_KEY, selection];
export const CATEGORIES_KEY = ["categories"];
export const TAGS_KEY = ["tags"];
const RECIPE_KEY = ["recipe"];
const SUGGESTIONS_KEY = ["search-suggestions"];
const recipeKey = (id: string) => [...RECIPE_KEY, id];

/*
 * Every request here works without a connection as well, from the copy on this device, or fails at
 * once instead of waiting without a word. Lists stay
 * in memory for a day: after an hour of cooking, the way back leads to the same place.
 */
export const OPTIONS = {
  networkMode: "always",
  staleTime: 60_000,
  gcTime: 24 * 60 * 60_000,
} as const;

export function useRecipes(selection: RecipeSelection) {
  const query = useInfiniteQuery({
    ...OPTIONS,
    queryKey: listKey(selection),
    queryFn: ({ signal, pageParam }) =>
      onlineFirst(
        () =>
          api.request(recipesEndpoint, {
            signal,
            query: {
              search: selection.search || undefined,
              category: selection.categoryIds,
              tag: selection.tagIds,
              favourites: selection.onlyFavourites ? "true" : undefined,
              order: selection.order,
              offset: pageParam,
            },
          }),
        () => copyOfRecipes(selection, pageParam),
      ),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.recipes.length, 0);
      return last.recipes.length > 0 && loaded < last.total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });

  // A recipe that was added meanwhile moves the others, so one can arrive twice.
  const unique = new Map(
    query.data?.pages.flatMap((page) => page.recipes).map((item) => [item.id, item]),
  );
  return {
    ...query,
    recipes: query.data && [...unique.values()],
    total: query.data?.pages.at(-1)?.total,
  };
}

/**
 * Suggestions for what has been typed. A newer text cancels the request for the older one, whose
 * suggestions stay until the new ones arrive. A failure stays silent: the list below reports it.
 */
export function useSearchSuggestions(text: string, { enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: [...SUGGESTIONS_KEY, text],
    queryFn: ({ signal }) =>
      onlineFirst(
        () => api.request(suggestionsEndpoint, { signal, query: { text } }),
        () => copyOfSuggestions(text),
      ),
    enabled: enabled && text !== "",
    networkMode: "always",
    staleTime: 10_000,
    gcTime: 60_000,
    retry: false,
    placeholderData: (previous, query) => {
      const before = query?.queryKey[1];
      // For a new word, the old suggestions would be wrong.
      return before && (text.startsWith(before) || before.startsWith(text))
        ? previous
        : undefined;
    },
  });
}

/** Changes recipes wherever they are loaded, so that every page shows it at once. */
export function changeLoadedRecipes(
  queryClient: QueryClient,
  change: <T extends RecipeSummary>(recipe: T) => T,
) {
  queryClient.setQueriesData<RecipePages>(
    { queryKey: LISTS_KEY },
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({ ...page, recipes: page.recipes.map(change) })),
      },
  );
  queryClient.setQueriesData<RecipeDetails>(
    { queryKey: RECIPE_KEY },
    (recipe) => recipe && change(recipe),
  );
}

/** Asks for the recipes on the screen again now, and for others when they are opened. */
export function refreshRecipes(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: LISTS_KEY });
  void queryClient.invalidateQueries({ queryKey: RECIPE_KEY });
}

/** After recipes have come back: everything that shows or counts recipes. */
export function refreshCollection(queryClient: QueryClient) {
  refreshRecipes(queryClient);
  void queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY });
  void queryClient.invalidateQueries({ queryKey: TAGS_KEY });
}

/** Takes a deleted recipe out of every list. */
export async function hideRecipe(queryClient: QueryClient, id: string) {
  // An answer that is still on its way would show it again.
  await queryClient.cancelQueries({ queryKey: LISTS_KEY });
  queryClient.setQueriesData<RecipePages>({ queryKey: LISTS_KEY }, (data) => {
    if (!data?.pages.some(({ recipes }) => recipes.some((item) => item.id === id))) {
      return data;
    }
    return {
      ...data,
      pages: data.pages.map(({ recipes, total }) => ({
        recipes: recipes.filter((recipe) => recipe.id !== id),
        total: total - 1,
      })),
    };
  });
  for (const queryKey of [LISTS_KEY, CATEGORIES_KEY, SUGGESTIONS_KEY]) {
    void queryClient.invalidateQueries({ queryKey });
  }
  // Its page is still open and about to close.
  void queryClient.invalidateQueries({ queryKey: recipeKey(id), refetchType: "none" });
}

const requestRecipe = (id: string, signal?: AbortSignal) =>
  api.request(recipeEndpoint, { signal, params: { id } });

const readRecipe = (id: string, signal: AbortSignal) =>
  onlineFirst(
    () => requestRecipe(id, signal),
    () => copyOfRecipe(id),
  );

/** What the user has saved of this recipe without a connection, a new one or an edit. */
const readWaiting = (id: string): RecipeDraft | null => {
  const names = [id, waitingDraftName({ base: null, recipeId: id })];
  return names.map(readDraft).find((draft) => draft?.waiting) ?? null;
};

/**
 * One recipe. `summary` is what a list has already loaded, and appears at once. A recipe that was
 * saved without a connection is shown as the user has written it, and `isOnlyHere` says that the
 * cookbook does not have it yet.
 */
export function useRecipe(id: string) {
  const queryClient = useQueryClient();
  const waiting = useDrafts(() => readWaiting(id), id);
  const query = useQuery({
    ...OPTIONS,
    queryKey: recipeKey(id),
    queryFn: ({ signal }) => readRecipe(id, signal),
  });
  const { data: categories = [] } = useQuery<Category[]>({
    queryKey: CATEGORIES_KEY,
    // Only names for a waiting recipe. Whoever shows categories loads them.
    enabled: false,
  });
  if (waiting && isShown(waiting)) {
    const data = waitingRecipe(waiting, categories, query.data);
    const isOnlyHere = waiting.base === null;
    return { ...query, data, summary: data as RecipeSummary, isOnlyHere };
  }
  // It was deleted while this page was open, or since the list was loaded.
  if (isRefusedWith(query.error, "NOT_FOUND")) {
    return { ...query, data: undefined, summary: undefined, isOnlyHere: false };
  }
  const { data } = query;
  const summary: RecipeSummary | undefined =
    data ??
    queryClient
      .getQueriesData<RecipePages>({ queryKey: LISTS_KEY })
      .flatMap(([, data]) => data?.pages ?? [])
      .flatMap((page) => page.recipes)
      .find((recipe) => recipe.id === id);
  return { ...query, data, summary, isOnlyHere: false };
}

/**
 * The recipe as it is at this moment, for its form. Asked for every time the form opens, and
 * never again while it is open.
 */
export function useRecipeToEdit(id: string) {
  return useQuery({
    queryKey: ["recipe-to-edit", id],
    queryFn: ({ signal }) => readRecipe(id, signal),
    networkMode: "always",
    staleTime: Infinity,
    gcTime: 0,
  });
}

export type SaveRequest = {
  id: string;
  recipe: RecipeInput;
  /** What the form started with. Null for a new recipe. */
  base: RecipeDraft["base"];
  /** Save a new recipe even if a similar one exists. */
  allowSimilar: boolean;
};

export type SaveResult =
  | EndpointResponse<typeof createRecipeEndpoint>
  /** Nothing was saved, because someone has changed the recipe since the form opened. */
  | { status: "changed"; newest: RecipeDetails }
  /** Nothing was saved, because someone has deleted the recipe since. */
  | { status: "deleted" };

/** Whether a photograph or a category of this recipe does not exist any more. */
async function lacksSomething(recipe: RecipeInput): Promise<boolean> {
  const { dishPhotoId, originalPhotoIds } = recipe;
  const ids = [...new Set([...(dishPhotoId ? [dishPhotoId] : []), ...originalPhotoIds])];
  const [{ photos }, { categories }] = await Promise.all([
    api.request(renewPhotosEndpoint, { body: { ids } }),
    api.request(categoriesEndpoint),
  ]);
  return (
    photos.length < ids.length ||
    recipe.categoryIds.some((id) => !categories.some((category) => category.id === id))
  );
}

/** Never overwrites or brings back anything without the user. */
export async function saveRecipe({
  id,
  recipe,
  base,
  allowSimilar,
}: SaveRequest): Promise<SaveResult> {
  const update = async (version: number) => ({
    status: "saved" as const,
    recipe: await api.request(updateRecipeEndpoint, {
      params: { id },
      body: { version, recipe },
    }),
  });
  try {
    if (base) return await update(base.version);
    return await api.request(createRecipeEndpoint, {
      body: { id, recipe, allowSimilar },
    });
  } catch (error) {
    const isMissing = isRefusedWith(error, "NOT_FOUND");
    if (!isMissing && !isRefusedWith(error, "VERSION_CONFLICT")) throw error;
    if (isMissing && (await lacksSomething(recipe))) throw error;
    let newest: RecipeDetails;
    try {
      newest = await requestRecipe(id);
    } catch (reason) {
      if (isRefusedWith(reason, "NOT_FOUND")) return { status: "deleted" };
      throw reason;
    }
    if (isMissing) throw error;
    // An earlier request has saved it, and only its answer got lost.
    if (isSameText(toRecipeInput(formFromRecipe(newest)), recipe)) {
      return { status: "saved", recipe: newest };
    }
    // A new favourite or a renamed category also raises the version. The text is the same,
    // so there is nothing to ask.
    if (base?.fingerprint === fingerprint(formFromRecipe(newest))) {
      return await update(newest.version);
    }
    return { status: "changed", newest };
  }
}

/** Shows a recipe that was just saved, and loads again whatever it could have changed. */
export function showSavedRecipe(queryClient: QueryClient, recipe: RecipeDetails) {
  queryClient.setQueryData(recipeKey(recipe.id), recipe);
  for (const queryKey of [LISTS_KEY, CATEGORIES_KEY, TAGS_KEY]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/**
 * Saves the form of a recipe. `onSaved` also runs when the user has left the form, and so does
 * `onUnreachable`, when the recipe has to wait for a connection.
 */
export function useSaveRecipe(
  onSaved: (recipe: RecipeDetails) => void,
  onUnreachable: (request: SaveRequest) => void,
) {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: saveRecipe,
    onSuccess: (result) => {
      if (result.status !== "saved") return;
      onSaved(result.recipe);
      showSavedRecipe(queryClient, result.recipe);
    },
    onError: async (error, request) => {
      if (!isUnreachable(error)) return;
      // When only this answer got lost, the form stays open and the user can try again.
      await checkConnection();
      if (getConnection() !== "online") onUnreachable(request);
    },
  });
}

const FAVOURITE_KEY = ["favourite"];

/** What the API last said about recipes whose heart is being saved. */
const savedFavourites = new Map<string, boolean>();

/**
 * Marks favourites. The heart answers at once, and turns back if saving fails. `failedId`
 * names the recipe that could not be saved.
 */
export function useFavourite(onSaved?: (recipe: RecipeSummary) => void) {
  const queryClient = useQueryClient();

  const show = (id: string, isFavourite: boolean) =>
    changeLoadedRecipes(queryClient, (recipe) =>
      recipe.id === id ? { ...recipe, isFavourite } : recipe,
    );

  /** False while a newer press of the same heart is waiting. That one decides then. */
  const isLastPress = (id: string) =>
    queryClient.isMutating({
      mutationKey: FAVOURITE_KEY,
      predicate: ({ state }) => (state.variables as RecipeSummary).id === id,
    }) <= 1;

  function refresh(id: string) {
    // Its version has grown.
    void queryClient.invalidateQueries({ queryKey: recipeKey(id) });
    return queryClient.invalidateQueries({
      queryKey: LISTS_KEY,
      predicate: ({ queryKey }) => (queryKey[1] as RecipeSelection).onlyFavourites,
    });
  }

  const mutation = useMutation({
    networkMode: "always",
    mutationKey: FAVOURITE_KEY,
    // One after the other, so that the last press wins.
    scope: { id: "favourite" },
    mutationFn: ({ id, isFavourite }: RecipeSummary) =>
      api.request(favouriteEndpoint, { params: { id }, body: { isFavourite } }),
    onMutate: async ({ id, isFavourite }) => {
      if (isLastPress(id)) savedFavourites.set(id, !isFavourite);
      // An answer that is still on its way would show the old state again.
      await queryClient.cancelQueries({ queryKey: LISTS_KEY });
      await queryClient.cancelQueries({ queryKey: recipeKey(id) });
      show(id, isFavourite);
    },
    onError: (_error, { id, isFavourite }) => {
      if (!isLastPress(id)) return;
      // Not simply the opposite: an earlier press may have failed as well.
      show(id, savedFavourites.get(id) ?? !isFavourite);
      void refresh(id);
    },
    onSuccess: (recipe) => {
      savedFavourites.set(recipe.id, recipe.isFavourite);
      onSaved?.(recipe);
      if (isLastPress(recipe.id)) return refresh(recipe.id);
    },
  });

  return {
    toggle: (recipe: RecipeSummary) =>
      mutation.mutate({ ...recipe, isFavourite: !recipe.isFavourite }),
    failedId: mutation.isError ? mutation.variables.id : undefined,
    error: mutation.error,
  };
}
