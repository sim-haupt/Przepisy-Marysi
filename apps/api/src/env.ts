import { parseEnv } from "@przepisy/shared";
import { z } from "zod";

const originSchema = z
  .url({ protocol: /^https?$/ })
  .refine((value) => URL.canParse(value) && new URL(value).origin === value, {
    message: "Must be an origin such as https://example.com, without a path or slash",
  });

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("production"),
    HOST: z.string().default("0.0.0.0"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    WEB_ORIGIN: z
      .string()
      .transform((value) => value.split(",").map((origin) => origin.trim()))
      .pipe(z.array(originSchema).min(1)),
  })
  .refine(
    ({ NODE_ENV, WEB_ORIGIN }) =>
      NODE_ENV !== "production" ||
      WEB_ORIGIN.every((origin) => origin.startsWith("https://")),
    // The session cookie is sent only over HTTPS in production.
    { path: ["WEB_ORIGIN"], message: "Must use https:// when NODE_ENV is production" },
  );

export type Env = z.output<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  return parseEnv(envSchema, source);
}
