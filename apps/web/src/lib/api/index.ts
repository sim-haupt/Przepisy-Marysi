import { createApiClient } from "./client";

/** next.config.ts passes this path on to the API. */
export const API_PATH = "/api";

export const api = createApiClient({ baseUrl: API_PATH });
