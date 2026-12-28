import { checkConnection, getConnection } from "../offline/connection";
import { createApiClient } from "./client";

/** next.config.ts passes this path on to the API. */
export const API_PATH = "/api";

/** Every failure is a reason to look at the connection. Returns whether it is lost already. */
export function noteNetworkError(): boolean {
  void checkConnection();
  return getConnection() === "offline";
}

export const api = createApiClient({
  baseUrl: API_PATH,
  onNetworkError: noteNetworkError,
});
