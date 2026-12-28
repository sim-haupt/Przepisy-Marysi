import {
  categoriesEndpoint,
  type EndpointResponse,
  favouriteEndpoint,
  recipeEndpoint,
  type RecipeOrder,
  recipesEndpoint,
  type RecipeSummary,
} from "@przepisy/shared";
import {
  type InfiniteData,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./api";

export type RecipeSelection = {
  search: string;
  categoryIds: string[];
  order: RecipeOrder;
  onlyFavourites: boolean;
};

export const ALL_RECIPES: RecipeSelection = {
  search: "",
  categoryIds: [],
  order: "edited",
  onlyFavourites: false,
};

type RecipePages = InfiniteData<EndpointResponse<typeof recipesEndpoint>, number>;

const LISTS_KEY = ["recipes"];
const listKey = (selection: RecipeSelection) => [...LISTS_KEY, selection];
const recipeKey = (id: string) => ["recipe", id];

/*
 * Fails at once without a connection, instead of waiting for one without a word. Lists stay
 * in memory for a day: after an hour of cooking, the way back leads to the same place.
 */
const OPTIONS = {
  networkMode: "always",
  staleTime: 60_000,
  gcTime: 24 * 60 * 60_000,
} as const;

export function useRecipes(selection: RecipeSelection) {
  const query = useInfiniteQuery({
    ...OPTIONS,
    queryKey: listKey(selection),
    queryFn: ({ signal, pageParam }) =>
      api.request(recipesEndpoint, {
        signal,
        query: {
          search: selection.search || undefined,
          category: selection.categoryIds,
          favourites: selection.onlyFavourites ? "true" : undefined,
          order: selection.order,
          offset: pageParam,
        },
      }),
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

/** One recipe. What a list has already loaded appears at once. */
export function useRecipe(id: string) {
  const queryClient = useQueryClient();
  return useQuery({
    ...OPTIONS,
    queryKey: recipeKey(id),
    queryFn: ({ signal }) => api.request(recipeEndpoint, { signal, params: { id } }),
    initialData: () =>
      queryClient
        .getQueriesData<RecipePages>({ queryKey: LISTS_KEY })
        .flatMap(([, data]) => data?.pages ?? [])
        .flatMap((page) => page.recipes)
        .find((recipe) => recipe.id === id),
    initialDataUpdatedAt: 0,
  });
}

export function useCategories() {
  return useQuery({
    ...OPTIONS,
    queryKey: ["categories"],
    queryFn: ({ signal }) => api.request(categoriesEndpoint, { signal }),
  });
}

/**
 * Marks favourites. The heart answers at once, and turns back if saving fails. `failedId`
 * names the recipe that could not be saved.
 */
export function useFavourite(onSaved?: (recipe: RecipeSummary) => void) {
  const queryClient = useQueryClient();

  function show(id: string, isFavourite: boolean) {
    const change = (recipe: RecipeSummary) =>
      recipe.id === id ? { ...recipe, isFavourite } : recipe;
    queryClient.setQueriesData<RecipePages>(
      { queryKey: LISTS_KEY },
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            recipes: page.recipes.map(change),
          })),
        },
    );
    queryClient.setQueryData<RecipeSummary>(
      recipeKey(id),
      (recipe) => recipe && change(recipe),
    );
  }

  const mutation = useMutation({
    networkMode: "always",
    // One after the other, so that the last press wins.
    scope: { id: "favourite" },
    mutationFn: ({ id, isFavourite }: RecipeSummary) =>
      api.request(favouriteEndpoint, { params: { id }, body: { isFavourite } }),
    onMutate: async ({ id, isFavourite }) => {
      // An answer that is still on its way would show the old state again.
      await queryClient.cancelQueries({ queryKey: LISTS_KEY });
      await queryClient.cancelQueries({ queryKey: recipeKey(id) });
      show(id, isFavourite);
    },
    onError: (_error, { id, isFavourite }) => show(id, !isFavourite),
    onSuccess: (recipe) => {
      onSaved?.(recipe);
      return queryClient.invalidateQueries({
        queryKey: LISTS_KEY,
        predicate: ({ queryKey }) => (queryKey[1] as RecipeSelection).onlyFavourites,
      });
    },
  });

  return {
    toggle: (recipe: RecipeSummary) =>
      mutation.mutate({ ...recipe, isFavourite: !recipe.isFavourite }),
    failedId: mutation.isError ? mutation.variables.id : undefined,
    error: mutation.error,
  };
}
