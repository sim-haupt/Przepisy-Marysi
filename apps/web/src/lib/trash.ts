import {
  deleteForeverEndpoint,
  type RecipeSummary,
  restoreRecipeEndpoint,
  trashEndpoint,
  type TrashedRecipe,
  trashRecipeEndpoint,
} from "@przepisy/shared";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./api";
import { isRefusedWith } from "./api/client";
import { removeFromCopy } from "./offline/synchronize";
import { hideRecipe, refreshCollection } from "./recipes";

/* Every request of the web app for deleted recipes. */

const TRASH_KEY = ["trash"];

export const useTrash = () =>
  useQuery({
    networkMode: "always",
    queryKey: TRASH_KEY,
    queryFn: async ({ signal }) => (await api.request(trashEndpoint, { signal })).recipes,
    refetchOnMount: "always",
  });

/** The recipe is where it should be already, or an earlier answer got lost. */
async function unlessGone(request: Promise<unknown>) {
  try {
    await request;
  } catch (error) {
    if (!isRefusedWith(error, "NOT_FOUND")) throw error;
  }
}

/** Moves a recipe to the trash. It leaves the lists and the copy on this device at once. */
export function useMoveToTrash() {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: ({ id }: Pick<RecipeSummary, "id" | "name">) =>
      unlessGone(api.request(trashRecipeEndpoint, { params: { id } })),
    onSuccess: async (_, { id }) => {
      // The other devices follow with their next update.
      await removeFromCopy(id);
      await hideRecipe(queryClient, id);
      void queryClient.invalidateQueries({ queryKey: TRASH_KEY });
    },
  });
}

async function leaveTrash(queryClient: QueryClient, id: string) {
  await queryClient.cancelQueries({ queryKey: TRASH_KEY });
  queryClient.setQueryData<TrashedRecipe[]>(TRASH_KEY, (recipes) =>
    recipes?.filter((recipe) => recipe.id !== id),
  );
  void queryClient.invalidateQueries({ queryKey: TRASH_KEY });
}

/** Puts a recipe back. The update that follows every change brings it to this device again. */
export function useRestoreRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: ({ id }: TrashedRecipe) =>
      api.request(restoreRecipeEndpoint, { params: { id }, body: {} }),
    onSuccess: async (_, { id }) => {
      await leaveTrash(queryClient, id);
      refreshCollection(queryClient);
    },
    // Another device has restored it or deleted it for good.
    onError: (error) => {
      if (isRefusedWith(error, "NOT_FOUND")) {
        void queryClient.invalidateQueries({ queryKey: TRASH_KEY });
      }
    },
  });
}

export function useDeleteForever() {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: ({ id }: TrashedRecipe) =>
      unlessGone(api.request(deleteForeverEndpoint, { params: { id } })),
    onSuccess: (_, { id }) => leaveTrash(queryClient, id),
  });
}
