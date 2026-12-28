import { z } from "zod";
import { defineEndpoint } from "./contract";

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  database: z.literal("up"),
  timestamp: z.iso.datetime(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** Answers 200 when the API and its database work, 503 DATABASE_UNAVAILABLE otherwise. */
export const healthEndpoint = defineEndpoint({
  method: "GET",
  path: "/health",
  response: healthResponseSchema,
});
