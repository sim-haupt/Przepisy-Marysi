import { deviceSessionEndpoint } from "@przepisy/shared";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  type QueryKey,
  useQuery,
} from "@tanstack/react-query";
import { api } from "./api";
import { ApiError } from "./api/client";
import { removeAllTimers } from "./cooking/timers";
import { hasCopy } from "./offline/collection-copy";
import { onlineFirst } from "./offline/online-first";
import { forgetCopy } from "./offline/synchronize";
import { removeAllDrafts } from "./recipe-drafts";

export const DEVICE_SESSION_KEY = ["device-session"];

/**
 * Asks the API whether this device is authorized. Asked again when the user returns. Without a
 * connection, a device that has a copy of the recipes was authorized the last time, and the
 * cookbook opens with this copy. The next answer of the API decides again.
 */
export function useDeviceSession() {
  return useQuery({
    queryKey: DEVICE_SESSION_KEY,
    queryFn: ({ signal }) =>
      onlineFirst(
        () => api.request(deviceSessionEndpoint, { signal }),
        async () => ((await hasCopy()) ? { status: "authorized" as const } : null),
      ),
    // Fail at once without a connection, instead of waiting for one without a word.
    networkMode: "always",
  });
}

/**
 * True only when the API says so. A lost connection says nothing about the device, and
 * must never be treated as a revoked one.
 */
export function isNotAuthorized(error: unknown): boolean {
  return error instanceof ApiError && error.code === "DEVICE_NOT_AUTHORIZED";
}

function shouldRetry(failureCount: number, error: Error) {
  // Asking again cannot fix a request that the API has rejected.
  const status = error instanceof ApiError ? error.details.status : undefined;
  if (status !== undefined && status < 500) return false;
  return failureCount < 2;
}

export function createQueryClient(): QueryClient {
  const isSessionKey = (key: QueryKey) => key[0] === DEVICE_SESSION_KEY[0];

  function handleError(error: Error, key?: QueryKey) {
    if (!isNotAuthorized(error)) return;
    if (key && isSessionKey(key)) {
      // Access has ended: forget what this device has loaded and stored.
      queryClient.removeQueries({ predicate: (query) => !isSessionKey(query.queryKey) });
      removeAllDrafts();
      removeAllTimers();
      void forgetCopy();
    } else {
      void queryClient.invalidateQueries({ queryKey: DEVICE_SESSION_KEY });
    }
  }

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: shouldRetry } },
    queryCache: new QueryCache({
      onError: (error, query) => handleError(error, query.queryKey),
    }),
    mutationCache: new MutationCache({ onError: (error) => handleError(error) }),
  });
  return queryClient;
}
