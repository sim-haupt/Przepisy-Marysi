import { createApiClient } from "./client";

/** next.config.ts passes this path on to the API. */
export const api = createApiClient({ baseUrl: "/api" });
