import {
  closeRecognitionEndpoint,
  type EndpointInput,
  type EndpointResponse,
  excludeDraftEndpoint,
  openRecognitionsEndpoint,
  type Recognition,
  recognitionEndpoint,
  type RecipeDetails,
  type RecipeInput,
  replaceDraftsEndpoint,
  retryRecognitionEndpoint,
  reviewDraftEndpoint,
  saveDraftsEndpoint,
  type SimilarDraft,
  startRecognitionEndpoint,
} from "@przepisy/shared";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./api";
import { ApiError } from "./api/client";
import { formFromRecipe, toRecipeInput } from "./recipe-form";
import { OPTIONS, showSavedRecipe } from "./recipes";

/* Every request of the web app for reading recipes and reviewing the result. */

export const importPath = (id: string) => `/dodaj/odczyt/${id}`;
export const draftPath = (id: string, draftId: string) =>
  `${importPath(id)}/przepis/${draftId}`;

export const RECOGNITIONS_KEY = ["recognitions"];
const OPEN_KEY = [...RECOGNITIONS_KEY, "open"];
const recognitionKey = (id: string) => [...RECOGNITIONS_KEY, id];

export const isReading = ({ status }: Recognition) =>
  status === "QUEUED" || status === "RUNNING" || status === "RETRYABLE";

const ASK_AGAIN_MS = 3_000;

/** One import. Asked for again and again while the AI is reading, also after a lost connection. */
export function useRecognition(id: string) {
  return useQuery({
    ...OPTIONS,
    queryKey: recognitionKey(id),
    queryFn: ({ signal }) => api.request(recognitionEndpoint, { signal, params: { id } }),
    refetchOnMount: "always",
    refetchInterval: ({ state }) =>
      state.data && isReading(state.data) ? ASK_AGAIN_MS : false,
  });
}

/** Imports that wait for the AI or for the user. */
export function useOpenRecognitions() {
  return useQuery({
    ...OPTIONS,
    queryKey: OPEN_KEY,
    queryFn: async ({ signal }) =>
      (await api.request(openRecognitionsEndpoint, { signal })).recognitions,
    refetchOnMount: "always",
    refetchInterval: ({ state }) =>
      state.data?.some(isReading) ? 2 * ASK_AGAIN_MS : false,
  });
}

async function showRecognition(queryClient: QueryClient, recognition: Recognition) {
  const queryKey = recognitionKey(recognition.id);
  // An answer that is still on its way would show the old state again.
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, recognition);
  void queryClient.invalidateQueries({ queryKey: OPEN_KEY });
}

/** A request that changes an import and answers with its new state. */
function useChange<Input>(request: (input: Input) => Promise<Recognition>) {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: request,
    onSuccess: (recognition) => showRecognition(queryClient, recognition),
  });
}

type Source = EndpointInput<typeof startRecognitionEndpoint>["body"]["source"];

/** The API answers a repeated request for the same material with the same import. */
export const useStartRecognition = () =>
  useChange((source: Source) =>
    api.request(startRecognitionEndpoint, { body: { id: crypto.randomUUID(), source } }),
  );

export const useRetryRecognition = () =>
  useChange((id: string) =>
    api.request(retryRecognitionEndpoint, { params: { id }, body: {} }),
  );

export const useCloseRecognition = () =>
  useChange((id: string) =>
    api.request(closeRecognitionEndpoint, { params: { id }, body: {} }),
  );

export const useReplaceDrafts = (id: string) =>
  useChange((body: EndpointInput<typeof replaceDraftsEndpoint>["body"]) =>
    api.request(replaceDraftsEndpoint, { params: { id }, body }),
  );

export const useExcludeDraft = (id: string) =>
  useChange(({ draftId, isExcluded }: { draftId: string; isExcluded: boolean }) =>
    api.request(excludeDraftEndpoint, { params: { id, draftId }, body: { isExcluded } }),
  );

type SavedDrafts = Extract<
  EndpointResponse<typeof saveDraftsEndpoint>,
  { status: "saved" }
>;

export type SaveReviewResult =
  | SavedDrafts
  | { status: "similar"; similar: SimilarDraft[] }
  /** Checked and stored, but not published. */
  | { status: "reviewed"; recognition: Recognition }
  /** Another text of this recipe is in the cookbook already. */
  | { status: "taken"; recognition: Recognition; recipeId: string | null };

type SaveReview = {
  recognitionId: string;
  draftId: string;
  recipe: RecipeInput;
  settled: string[];
  /** False only stores the review, for saving it later. */
  publish: boolean;
  allowSimilar: boolean;
};

const publish = (id: string, draftIds: string[], allowSimilar: boolean) =>
  api.request(saveDraftsEndpoint, {
    params: { id },
    body: { draftIds, allowSimilar },
  });

/** The text of a recipe without the ids of its lines, which change when it is saved. */
const words = (recipe: RecipeInput) =>
  JSON.stringify(
    {
      ...recipe,
      categoryIds: recipe.categoryIds.toSorted(),
      tags: recipe.tags.toSorted(),
    },
    (key, value: unknown) => (key === "id" ? undefined : value),
  );

async function saveReview(input: SaveReview): Promise<SaveReviewResult> {
  const { recognitionId: id, draftId, recipe, settled } = input;
  try {
    const recognition = await api.request(reviewDraftEndpoint, {
      params: { id, draftId },
      body: { recipe, settled },
    });
    if (!input.publish) return { status: "reviewed", recognition };
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "VERSION_CONFLICT")) throw error;
    const recognition = await api.request(recognitionEndpoint, { params: { id } });
    const draft = recognition.drafts.find((one) => one.id === draftId);
    if (draft?.status !== "SAVED") throw error;
    // An earlier request has saved it, and only its answer got lost.
    const answer = await publish(id, [draftId], true);
    const saved = answer.status === "saved" ? answer.recipes[0] : undefined;
    return saved && words(toRecipeInput(formFromRecipe(saved))) === words(recipe)
      ? answer
      : { status: "taken", recognition, recipeId: draft.recipeId };
  }
  return publish(id, [draftId], input.allowSimilar);
}

function useShowSaved() {
  const queryClient = useQueryClient();
  return async (result: SaveReviewResult) => {
    if (result.status === "similar") return;
    await showRecognition(queryClient, result.recognition);
    if (result.status !== "saved") return;
    for (const recipe of result.recipes) showSavedRecipe(queryClient, recipe);
  };
}

/** Stores a checked recipe, and publishes it if asked to. `onDone` runs when it is safe. */
export function useSaveReview(onDone: (recipe: RecipeDetails | null) => void) {
  const showSaved = useShowSaved();
  return useMutation({
    networkMode: "always",
    mutationFn: saveReview,
    onSuccess: async (result) => {
      if (result.status === "saved") onDone(result.recipes[0] ?? null);
      if (result.status === "reviewed") onDone(null);
      await showSaved(result);
    },
  });
}

/** Publishes recipes that were checked before. */
export function usePublishDrafts(id: string) {
  const showSaved = useShowSaved();
  return useMutation({
    networkMode: "always",
    mutationFn: ({
      draftIds,
      allowSimilar,
    }: {
      draftIds: string[];
      allowSimilar: boolean;
    }): Promise<SaveReviewResult> => publish(id, draftIds, allowSimilar),
    onSuccess: showSaved,
  });
}
