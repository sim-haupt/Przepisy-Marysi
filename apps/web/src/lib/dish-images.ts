import {
  acceptDishImageEndpoint,
  type DishImage,
  type DishImageErrorCode,
  type DishImageRecipe,
  dishImagesEndpoint,
  discardDishImagesEndpoint,
  type MissingDishImages,
  missingDishImagesEndpoint,
  startDishImageEndpoint,
  startMissingDishImagesEndpoint,
  stopMissingDishImagesEndpoint,
} from "@przepisy/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { api } from "./api";
import { refreshRecipes } from "./recipes";

/* Every request of the web app for photographs of dishes that AI makes. */

const imagesKey = (recipeId: string) => ["dish-images", recipeId];

export const isGenerating = ({ status }: DishImage) =>
  status === "QUEUED" || status === "RUNNING" || status === "RETRYABLE";

const ASK_AGAIN_MS = 2_000;

/**
 * The generated images of a recipe that wait for a decision. The API keeps them, so they are
 * still there after a reload or a lost connection.
 */
export function useDishImages(recipeId: string) {
  const queryClient = useQueryClient();
  const queryKey = imagesKey(recipeId);
  // One request after the other, so that cancelling never overtakes the start.
  const scope = { id: queryKey.join(":") };
  const show = async (images: DishImage[]) => {
    // An answer that is still on its way would show the old state again.
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, images);
  };
  const askAgain = () => queryClient.invalidateQueries({ queryKey });

  const query = useQuery({
    networkMode: "always",
    queryKey,
    queryFn: async ({ signal }) =>
      (await api.request(dishImagesEndpoint, { signal, query: { recipeId } })).images,
    refetchOnMount: "always",
    refetchInterval: ({ state }) =>
      state.data?.some(isGenerating) ? ASK_AGAIN_MS : false,
  });

  const start = useMutation({
    networkMode: "always",
    scope,
    mutationFn: async (request: { id: string; recipe: DishImageRecipe }) =>
      (await api.request(startDishImageEndpoint, { body: { ...request, recipeId } }))
        .images,
    onSuccess: show,
    // Perhaps only the answer got lost.
    onError: askAgain,
  });

  const accept = useMutation({
    networkMode: "always",
    scope,
    mutationFn: (id: string) =>
      api.request(acceptDishImageEndpoint, { params: { id }, body: {} }),
    onSuccess: () => show([]),
    onError: askAgain,
  });

  const discard = useMutation({
    networkMode: "always",
    scope,
    mutationFn: async () =>
      (await api.request(discardDishImagesEndpoint, { body: { recipeId } })).images,
    onSuccess: show,
  });

  return { images: query.data ?? [], isOffline: query.isError, start, accept, discard };
}

const MISSING_KEY = ["missing-dish-images"];

/** The photographs for all recipes without one. The API makes them, also without this page. */
export function useMissingDishImages() {
  const queryClient = useQueryClient();
  const show = async (state: MissingDishImages) => {
    await queryClient.cancelQueries({ queryKey: MISSING_KEY });
    queryClient.setQueryData(MISSING_KEY, state);
  };
  /** Stays the same until an answer has come, so that a repeated request starts nothing new. */
  const nextRun = useRef<string>(null);

  const query = useQuery({
    networkMode: "always",
    queryKey: MISSING_KEY,
    queryFn: ({ signal }) => api.request(missingDishImagesEndpoint, { signal }),
    refetchOnMount: "always",
    refetchInterval: ({ state }) => (state.data?.run?.waiting ? ASK_AGAIN_MS : false),
  });

  // The lists show each new photograph.
  const key = query.data?.run ? `${query.data.run.id} ${query.data.run.added}` : null;
  const shown = useRef<string>(undefined);
  useEffect(() => {
    if (key && shown.current !== undefined && shown.current !== key) {
      refreshRecipes(queryClient);
    }
    if (query.data) shown.current = key ?? "";
  }, [key, query.data, queryClient]);

  const stop = useMutation({
    networkMode: "always",
    mutationFn: () => api.request(stopMissingDishImagesEndpoint, { body: {} }),
    onSuccess: show,
  });

  const start = useMutation({
    networkMode: "always",
    mutationFn: () => {
      nextRun.current ??= crypto.randomUUID();
      return api.request(startMissingDishImagesEndpoint, {
        body: { id: nextRun.current },
      });
    },
    onSuccess: async (state) => {
      nextRun.current = null;
      stop.reset();
      await show(state);
    },
  });

  return { ...query, start, stop };
}

const UNAVAILABLE =
  "Przygotowywanie zdjęć jest teraz niedostępne. Możesz zrobić zdjęcie albo wybrać gotowe.";
const TRY_AGAIN = "Coś poszło nie tak. Spróbuj ponownie za chwilę.";

const FAILURES: Record<DishImageErrorCode, string> = {
  SERVICE_UNAVAILABLE: TRY_AGAIN,
  TIMED_OUT: "Trwało to zbyt długo. Spróbuj ponownie za chwilę.",
  RESULT_INVALID: TRY_AGAIN,
  REFUSED:
    "Z tego przepisu nie udało się przygotować zdjęcia. Możesz zrobić je samodzielnie albo wybrać gotowe.",
  REQUEST_REJECTED: UNAVAILABLE,
  NOT_CONFIGURED: UNAVAILABLE,
  QUOTA_EXHAUSTED: UNAVAILABLE,
  STORAGE_UNAVAILABLE: TRY_AGAIN,
  INTERRUPTED: TRY_AGAIN,
  CANCELLED: TRY_AGAIN,
  INTERNAL_ERROR: TRY_AGAIN,
};

/** Why an image could not be made, and what to do next. */
export const failureMessage = ({ errorCode }: DishImage) =>
  FAILURES[errorCode ?? "INTERNAL_ERROR"];

/** The same for several recipes at once. */
export function runFailureMessage(errorCode: DishImageErrorCode | null) {
  const message = FAILURES[errorCode ?? "INTERNAL_ERROR"];
  if (message === UNAVAILABLE) return "Przygotowywanie zdjęć jest teraz niedostępne.";
  return errorCode === "REFUSED"
    ? "Do tych przepisów możesz dodać własne zdjęcia."
    : "Spróbuj ponownie za chwilę.";
}
