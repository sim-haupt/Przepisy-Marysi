import { env } from "@/env";
import { createApiClient } from "./client";

export const api = createApiClient({ baseUrl: env.NEXT_PUBLIC_API_URL });
