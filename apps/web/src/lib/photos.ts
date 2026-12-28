import {
  type Photo,
  type PhotoRole,
  type PhotoRotation,
  photoUpload,
  type RecipeDetails,
  type RecipeSummary,
  renewPhotosEndpoint,
  rotatePhotoEndpoint,
} from "@przepisy/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, API_PATH, noteNetworkError } from "./api";
import { ApiError, readAnswer } from "./api/client";
import { changeLoadedRecipes, refreshRecipes } from "./recipes";

/* Every request of the web app for photographs. */

export const photoAddress = (path: string) => `${API_PATH}${path}`;

/** For an `img`: the browser chooses among the sizes. */
export function photoSources({ images }: Photo) {
  return {
    src: photoAddress(images.at(-1)!.url),
    srcSet: images.map(({ url, width }) => `${photoAddress(url)} ${width}w`).join(", "),
  };
}

type UploadOptions = {
  signal: AbortSignal;
  /** From 0 to 1. At 1, the file has arrived and the API works on it. */
  onProgress: (progress: number) => void;
};

/** Waits between the attempts to send a file. A weak connection often returns soon. */
const PAUSES_MS = [1_000, 4_000];

/**
 * Sends a file and tries again when the connection or the server fails. Sending it twice does
 * no harm, because the API recognizes a file that it already has.
 */
export async function uploadPhoto(
  file: Blob,
  role: PhotoRole,
  options: UploadOptions,
): Promise<Photo> {
  for (const pause of PAUSES_MS) {
    try {
      return await sendFile(file, role, options);
    } catch (error) {
      if (options.signal.aborted || !canRetryUpload(error)) throw error;
      // Without any connection, waiting for the next attempt only delays the reason.
      if (error instanceof ApiError && error.code === "NEEDS_CONNECTION") throw error;
      options.onProgress(0);
      await new Promise((resolve) => setTimeout(resolve, pause));
      options.signal.throwIfAborted();
    }
  }
  return sendFile(file, role, options);
}

/** False when the API has looked at the file and refused it. */
export function canRetryUpload(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  const { status } = error.details;
  return status === undefined || status >= 500 || status === 429;
}

const UPLOAD_TIMEOUT_MS = 5 * 60_000;

/** `fetch` cannot tell how much of a file has been sent. */
function sendFile(
  file: Blob,
  role: PhotoRole,
  { signal, onProgress }: UploadOptions,
): Promise<Photo> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    const fail = () => {
      const isOffline = !signal.aborted && noteNetworkError();
      reject(new ApiError(isOffline ? "NEEDS_CONNECTION" : "NETWORK_ERROR"));
    };
    request.open("POST", `${photoAddress(photoUpload.path)}?role=${role}`);
    // Browsers without support for HEIC do not know the type of the file.
    request.setRequestHeader("content-type", file.type || "application/octet-stream");
    request.setRequestHeader("accept", "application/json");
    request.timeout = UPLOAD_TIMEOUT_MS;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onerror = fail;
    request.ontimeout = fail;
    request.onabort = fail;
    request.onload = () => {
      try {
        resolve(readAnswer(photoUpload.response, request.status, request.responseText));
      } catch (error) {
        reject(error instanceof Error ? error : new ApiError("INVALID_RESPONSE"));
      }
    };
    request.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort);
    request.send(file);
  });
}

/** Returns the photographs that still exist, and keeps them for the unfinished form. */
export const renewPhotos = async (ids: string[], signal: AbortSignal) =>
  (await api.request(renewPhotosEndpoint, { signal, body: { ids } })).photos;

/** The photograph of a dish in a review. Null for none, also when it no longer exists. */
export const useDishPhoto = (id: string | null) =>
  useQuery({
    networkMode: "always",
    staleTime: Infinity,
    queryKey: ["dish-photo", id],
    queryFn: async ({ signal }) =>
      id === null ? null : ((await renewPhotos([id], signal))[0] ?? null),
  });

const NEXT_ROTATION: Record<PhotoRotation, PhotoRotation> = {
  0: 90,
  90: 180,
  180: 270,
  270: 0,
};

/** Turns a photograph to the right, at once and in every recipe that shows it. */
export function useRotatePhoto(onRotated: (photo: Photo) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: ({ id, rotation }: Photo) =>
      api.request(rotatePhotoEndpoint, {
        params: { id },
        body: { rotation: NEXT_ROTATION[rotation] },
      }),
    onSuccess: (photo) => {
      onRotated(photo);
      const newest = (old: Photo) => (old.id === photo.id ? photo : old);
      changeLoadedRecipes(queryClient, <T extends RecipeSummary>(recipe: T): T => ({
        ...recipe,
        dishPhoto: recipe.dishPhoto && newest(recipe.dishPhoto),
        // Only the whole recipe has these, and not its card in a list.
        ...("originalPhotos" in recipe && {
          originalPhotos: (recipe as unknown as RecipeDetails).originalPhotos.map(newest),
        }),
      }));
      refreshRecipes(queryClient);
      // Imports show the same photographs.
      void queryClient.invalidateQueries({ queryKey: ["recognitions"] });
    },
  });
}
