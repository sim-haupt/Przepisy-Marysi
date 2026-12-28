import {
  backupEndpoint,
  backupFile,
  beginRestorationEndpoint,
  endRestorationEndpoint,
  type Restoration,
  RESTORATION_PART_BYTES,
  restorationEndpoint,
  restorationUpload,
  type SimilarChoice,
  startRestorationEndpoint,
} from "@przepisy/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, API_PATH, noteNetworkError } from "./api";
import { ApiError, readAnswer } from "./api/client";
import { updateCopyNow } from "./offline/keep-up";
import { refreshCollection } from "./recipes";

/* Every request of the web app for copies of the whole cookbook. */

/** What a copy would contain now. */
export const useBackupSummary = () =>
  useQuery({
    networkMode: "always",
    queryKey: ["backup"],
    queryFn: ({ signal }) => api.request(backupEndpoint, { signal }),
    staleTime: 0,
    gcTime: 0,
  });

/** The browser saves the file by itself, also after the user has left the page. */
export const BACKUP_ADDRESS = `${API_PATH}${backupFile.path}`;

// --- Restoring --------------------------------------------------------------

/** Waits between the attempts to send a part. */
const PAUSES_MS = [1_000, 4_000, 10_000];
const PART_TIMEOUT_MS = 5 * 60_000;

/** False when the API has looked at the request and refused it. */
const canRetry = (error: unknown) => {
  if (!(error instanceof ApiError)) return false;
  const { status } = error.details;
  return status === undefined || status >= 500 || status === 429;
};

async function sendPart(
  id: string,
  offset: number,
  part: Blob,
  signal: AbortSignal,
): Promise<Restoration> {
  const path = restorationUpload.path.replace(":id", id);
  let response: Response;
  let body: string;
  try {
    response = await fetch(`${API_PATH}${path}?offset=${offset}`, {
      method: "PUT",
      headers: {
        accept: "application/json",
        "content-type": "application/octet-stream",
      },
      body: part,
      signal: AbortSignal.any([signal, AbortSignal.timeout(PART_TIMEOUT_MS)]),
    });
    body = await response.text();
  } catch (cause) {
    if (signal.aborted) throw cause;
    throw new ApiError(noteNetworkError() ? "NEEDS_CONNECTION" : "NETWORK_ERROR", {
      cause,
    });
  }
  return readAnswer(restorationUpload.response, response.status, body);
}

async function sendPartWithRetries(...request: Parameters<typeof sendPart>) {
  const signal = request[3];
  for (const pause of PAUSES_MS) {
    try {
      return await sendPart(...request);
    } catch (error) {
      if (signal.aborted || !canRetry(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, pause));
      signal.throwIfAborted();
    }
  }
  return sendPart(...request);
}

type Sending = { file: File; restoration: Restoration | null };

/** Sends a file part by part. `sending` remembers how far it came, for another attempt. */
export async function sendBackup(
  sending: Sending,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
): Promise<Restoration> {
  const { file } = sending;
  sending.restoration ??= await api.request(beginRestorationEndpoint, {
    signal,
    body: { byteSize: file.size },
  });
  for (;;) {
    const { id, state } = sending.restoration;
    if (state.step !== "uploading") return sending.restoration;
    onProgress(state.received / file.size);
    const end = state.received + RESTORATION_PART_BYTES;
    const part = file.slice(state.received, end);
    sending.restoration = await sendPartWithRetries(id, state.received, part, signal);
  }
}

const RESTORATION_KEY = ["restoration"];
const ASK_AGAIN_MS = 1_000;

const isWorking = (restoration: Restoration | null | undefined) =>
  restoration?.state.step === "checking" || restoration?.state.step === "restoring";

/** Everything that the page for restoring needs. The API remembers how far it is. */
export function useRestoration() {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<number | null>(null);
  const sending = useRef<Sending>(null);
  const stop = useRef<AbortController>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const query = useQuery({
    networkMode: "always",
    queryKey: RESTORATION_KEY,
    queryFn: async ({ signal }) =>
      (await api.request(restorationEndpoint, { signal })).restoration,
    refetchOnMount: "always",
    gcTime: 0,
    refetchInterval: ({ state }) => (isWorking(state.data) ? ASK_AGAIN_MS : false),
  });
  const show = async (restoration: Restoration | null) => {
    // An answer that is still on its way would show the old state again.
    await queryClient.cancelQueries({ queryKey: RESTORATION_KEY });
    queryClient.setQueryData(RESTORATION_KEY, restoration);
  };
  const askAgain = () => queryClient.invalidateQueries({ queryKey: RESTORATION_KEY });

  const step = query.data?.state.step;
  useEffect(() => {
    if (step !== "done") return;
    refreshCollection(queryClient);
    // The copy on this device follows at once, too.
    void updateCopyNow();
  }, [queryClient, step]);

  const send = useMutation({
    networkMode: "always",
    mutationFn: (next: Sending) => {
      sending.current = next;
      stop.current?.abort();
      stop.current = new AbortController();
      setProgress(0);
      return sendBackup(next, stop.current.signal, setProgress);
    },
    onSuccess: show,
    onSettled: () => setProgress(null),
  });

  const start = useMutation({
    networkMode: "always",
    mutationFn: ({ id, similar }: { id: string; similar: SimilarChoice }) =>
      api.request(startRestorationEndpoint, { params: { id }, body: { similar } }),
    onSuccess: show,
    onError: askAgain,
  });

  const end = useMutation({
    networkMode: "always",
    mutationFn: (id: string) => api.request(endRestorationEndpoint, { params: { id } }),
    onSuccess: () => show(null),
    onError: askAgain,
  });

  return {
    query,
    /** From 0 to 1 while a file is being sent. */
    progress: send.isPending ? (progress ?? 0) : null,
    sendError: send.error,
    send: (file: File) => send.mutate({ file, restoration: null }),
    /** Goes on where it stopped, if the API still knows the file. */
    sendAgain() {
      const last = sending.current;
      if (!last) return send.reset();
      const isLost = send.error instanceof ApiError && !canRetry(send.error);
      send.mutate(isLost ? { ...last, restoration: null } : last);
    },
    cancelSending() {
      stop.current?.abort();
      const id = sending.current?.restoration?.id;
      send.reset();
      if (id) end.mutate(id);
    },
    start,
    end,
  };
}
