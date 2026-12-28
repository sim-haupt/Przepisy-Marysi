import type { Photo, PhotoRole } from "@przepisy/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEVICE_SESSION_KEY, isNotAuthorized } from "./device-session";
import { uploadPhoto } from "./photos";

export type Upload = {
  file: File;
  /** Shows the file before it has arrived. Not every browser can show every kind. */
  previewUrl: string;
  /** From 0 to 1. */
  progress: number;
  /** Null as long as it goes on. */
  error: unknown;
};

/**
 * Sends photographs to the API, one after the other and each for a place that the caller
 * names. A new file for the same place replaces the one that is on its way.
 */
export function usePhotoUploads(
  role: PhotoRole,
  /** Must not depend on values that change while a photograph is on its way. */
  onUploaded: (id: string, photo: Photo) => void,
) {
  const queryClient = useQueryClient();
  const [uploads, setUploads] = useState<ReadonlyMap<string, Upload>>(new Map());
  const running = useRef(new Map<string, { stop: AbortController; url: string }>());
  const queue = useRef(Promise.resolve());

  const cancel = useCallback((id: string) => {
    const upload = running.current.get(id);
    if (!upload) return;
    running.current.delete(id);
    upload.stop.abort();
    URL.revokeObjectURL(upload.url);
    setUploads((uploads) => {
      const others = new Map(uploads);
      others.delete(id);
      return others;
    });
  }, []);

  function start(id: string, file: File) {
    cancel(id);
    const stop = new AbortController();
    const url = URL.createObjectURL(file);
    running.current.set(id, { stop, url });
    const show = (state: Pick<Upload, "progress" | "error">) => {
      if (stop.signal.aborted) return;
      setUploads((uploads) =>
        new Map(uploads).set(id, { file, previewUrl: url, ...state }),
      );
    };
    show({ progress: 0, error: null });

    queue.current = queue.current.then(async () => {
      if (stop.signal.aborted) return;
      try {
        const photo = await uploadPhoto(file, role, {
          signal: stop.signal,
          onProgress: (progress) => show({ progress, error: null }),
        });
        if (stop.signal.aborted) return;
        onUploaded(id, photo);
        cancel(id);
      } catch (error) {
        show({ progress: 0, error });
        if (isNotAuthorized(error)) {
          void queryClient.invalidateQueries({ queryKey: DEVICE_SESSION_KEY });
        }
      }
    });
  }

  function retry(id: string) {
    const upload = uploads.get(id);
    if (upload) start(id, upload.file);
  }

  useEffect(() => {
    const uploads = running.current;
    return () => [...uploads.keys()].forEach(cancel);
  }, [cancel]);

  const isWaiting = uploads.size > 0;
  useEffect(() => {
    if (!isWaiting) return;
    // The files are not kept on the device.
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isWaiting]);

  const states = [...uploads.values()];
  return {
    uploads,
    start,
    retry,
    cancel,
    isBusy: states.some((upload) => upload.error === null),
    hasFailed: states.some((upload) => upload.error !== null),
  };
}

export type PhotoUploads = ReturnType<typeof usePhotoUploads>;

/** Why a form cannot be saved yet, or null. */
export function uploadProblem({ isBusy, hasFailed }: PhotoUploads): string | null {
  if (isBusy) return "Zdjęcia jeszcze się dodają. Poczekaj chwilę.";
  if (hasFailed) {
    return "Nie wszystkie zdjęcia się dodały. Spróbuj ponownie albo je usuń.";
  }
  return null;
}
