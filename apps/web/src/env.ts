import { parseEnv } from "@przepisy/shared";
import { z } from "zod";

/**
 * Public settings only: these values are visible to anyone who opens the page.
 * Next.js replaces `process.env.NEXT_PUBLIC_*` at build time only where the full name is
 * written out, so each variable has to be listed here.
 */
export const env = parseEnv(
  z.object({ NEXT_PUBLIC_API_URL: z.url({ protocol: /^https?$/ }) }),
  { NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL },
);
