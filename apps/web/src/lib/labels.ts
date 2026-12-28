import {
  categoriesEndpoint,
  type Category,
  categoryChanges,
  type Label,
  normalizeName,
  tagChanges,
  tagsEndpoint,
} from "@przepisy/shared";
import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./api";
import { isRefusedWith } from "./api/client";
import { copyOfCategories, copyOfTags } from "./offline/collection-copy";
import { onlineFirst } from "./offline/online-first";
import { changeLabelsInDrafts } from "./recipe-drafts";
import type { RecipeLabels } from "./recipe-form";
import {
  CATEGORIES_KEY,
  changeLoadedRecipes,
  OPTIONS,
  refreshRecipes,
  TAGS_KEY,
} from "./recipes";

/* Every request of the web app for categories and tags, together called labels. */

export type LabelKind = "category" | "tag";

const CHANGES = { category: categoryChanges, tag: tagChanges };
const KEYS = { category: CATEGORIES_KEY, tag: TAGS_KEY };

const categoriesQuery = queryOptions({
  ...OPTIONS,
  queryKey: CATEGORIES_KEY,
  queryFn: ({ signal }) =>
    onlineFirst(
      async () => (await api.request(categoriesEndpoint, { signal })).categories,
      copyOfCategories,
    ),
});

const tagsQuery = queryOptions({
  ...OPTIONS,
  queryKey: TAGS_KEY,
  queryFn: ({ signal }) =>
    onlineFirst(
      async () => (await api.request(tagsEndpoint, { signal })).tags,
      copyOfTags,
    ),
});

export const useCategories = ({ enabled = true } = {}) =>
  useQuery({ ...categoriesQuery, enabled });

export const useTags = ({ enabled = true } = {}) => useQuery({ ...tagsQuery, enabled });

/** The labels of this kind that has the same name, apart from capitals and spaces. */
export const findLabel = <T extends { name: string }>(
  labels: T[] | undefined,
  name: string,
): T | undefined =>
  labels?.find((label) => normalizeName(label.name) === normalizeName(name));

/** What the API has said last, without waiting for the next drawing of the screen. */
const loadedLabels = (queryClient: QueryClient, kind: LabelKind) =>
  queryClient.getQueryData<Label[]>(KEYS[kind]);

/** Creates a label, or renames `label`. */
export function useSaveLabel(kind: LabelKind) {
  const queryClient = useQueryClient();
  const queryKey = KEYS[kind];
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: ({ label, name }: { label: Label | null; name: string }) =>
      label
        ? api.request(CHANGES[kind].rename, { params: { id: label.id }, body: { name } })
        : api.request(CHANGES[kind].create, { body: { name } }),
    onSuccess: async (saved, { label }) => {
      await queryClient.cancelQueries({ queryKey });
      if (label) {
        queryClient.setQueryData<Label[]>(queryKey, (labels) =>
          labels?.map((item) => (item.id === saved.id ? { ...item, ...saved } : item)),
        );
        showInRecipes(queryClient, kind, label, saved);
      } else {
        queryClient.setQueryData<(Label | Category)[]>(
          queryKey,
          (labels) =>
            labels && [
              ...labels,
              kind === "category" ? { ...saved, recipeCount: 0 } : saved,
            ],
        );
      }
      void queryClient.invalidateQueries({ queryKey });
    },
    // The list on the screen was out of date, or the answer to a change got lost.
    onError: (error) => {
      const refreshed = queryClient.invalidateQueries({ queryKey });
      if (isRefusedWith(error, "NAME_TAKEN")) return refreshed;
    },
  });
  return {
    ...mutation,
    find: (name: string) => findLabel(loadedLabels(queryClient, kind), name),
  };
}

/** Deletes a label. Its recipes stay, without it. */
export function useDeleteLabel(kind: LabelKind) {
  const queryClient = useQueryClient();
  const queryKey = KEYS[kind];
  return useMutation({
    networkMode: "always",
    mutationFn: async ({ id }: Label) => {
      try {
        await api.request(CHANGES[kind].remove, { params: { id } });
      } catch (error) {
        // Already deleted, by another device or by a request whose answer got lost.
        if (!isRefusedWith(error, "NOT_FOUND")) throw error;
      }
    },
    onSuccess: async (_, label) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<Label[]>(queryKey, (labels) =>
        labels?.filter(({ id }) => id !== label.id),
      );
      showInRecipes(queryClient, kind, label, null);
      void queryClient.invalidateQueries({ queryKey });
    },
  });
}

/** Renames or removes a label in loaded recipes and in unfinished forms. */
function showInRecipes(
  queryClient: QueryClient,
  kind: LabelKind,
  { id, name }: Label,
  saved: Label | null,
) {
  const names = (list: string[]) =>
    list.flatMap((item) =>
      normalizeName(item) !== normalizeName(name) ? item : (saved?.name ?? []),
    );
  const inForms = ({ categoryIds, tags }: RecipeLabels): RecipeLabels =>
    kind === "tag"
      ? { categoryIds, tags: [...new Set(names(tags))] }
      : { categoryIds: saved ? categoryIds : categoryIds.filter((i) => i !== id), tags };

  changeLoadedRecipes(queryClient, (recipe) => ({
    ...recipe,
    ...(kind === "category" && { categories: names(recipe.categories) }),
    // Only the whole recipe has these, and not its card in a list.
    ...("tags" in recipe && inForms(recipe as unknown as RecipeLabels)),
  }));
  changeLabelsInDrafts(inForms);
  refreshRecipes(queryClient);
}
