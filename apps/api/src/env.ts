import { parseEnv } from "@przepisy/shared";
import { z } from "zod";

const originSchema = z
  .url({ protocol: /^https?$/ })
  .refine((value) => URL.canParse(value) && new URL(value).origin === value, {
    message: "Must be an origin such as https://example.com, without a path or slash",
  });

/** Also read by the evaluation, which needs nothing else. */
export const recognitionSettings = {
  /** Without it, the cookbook works, but cannot read recipes or make images. */
  OPENAI_API_KEY: z.string().optional(),
  /** Only for tests, which run a stand-in on this computer. */
  OPENAI_BASE_URL: z.url({ protocol: /^https?$/ }).optional(),
  OPENAI_MODEL: z.string().default("gpt-6.2-sol"),
  OPENAI_REASONING_EFFORT: z
    .enum(["none", "low", "medium", "high", "xhigh", "max"])
    .default("low"),
};

/** Images of dishes use the same key and address. Also read by their evaluation. */
export const dishImageSettings = {
  OPENAI_IMAGE_MODEL: z.string().default("gpt-image-2.6-sunburst"),
  OPENAI_IMAGE_QUALITY: z
    .enum(["auto", "low", "medium", "high", "xhigh", "max"])
    .default("medium"),
};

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
    /** Who gets the requests for access. Without it and the key, only setup links work. */
    ADMIN_EMAIL: z.email().optional(),
    /** Key of resend.com, which sends the emails. */
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default("Przepisy Marysi <onboarding@resend.dev>"),
    /** Only for tests, which run a stand-in on this computer. */
    RESEND_BASE_URL: z.url({ protocol: /^https?$/ }).default("https://api.resend.com"),
    /** Only for tests, which run a stand-in for the push services of browsers. */
    PUSH_TEST_ORIGIN: originSchema.optional(),
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }),
    S3_REGION: z.string().default("auto"),
    S3_BUCKET: z.string(),
    S3_ACCESS_KEY_ID: z.string(),
    S3_SECRET_ACCESS_KEY: z.string(),
    S3_FORCE_PATH_STYLE: z.stringbool().default(false),
    MAX_PHOTO_MEGABYTES: z.coerce.number().min(1).max(200).default(30),
    MAX_PHOTO_MEGAPIXELS: z.coerce.number().min(1).max(250).default(64),
    MAX_BACKUP_GIGABYTES: z.coerce.number().min(0.01).max(1000).default(10),
    ...recognitionSettings,
    ...dishImageSettings,
  })
  .refine(
    ({ NODE_ENV, WEB_ORIGIN }) =>
      NODE_ENV !== "production" ||
      WEB_ORIGIN.every((origin) => origin.startsWith("https://")),
    // The session cookie is sent only over HTTPS in production.
    { path: ["WEB_ORIGIN"], message: "Must use https:// when NODE_ENV is production" },
  )
  .refine(
    ({ NODE_ENV, S3_ENDPOINT }) =>
      NODE_ENV !== "production" || S3_ENDPOINT.startsWith("https://"),
    { path: ["S3_ENDPOINT"], message: "Must use https:// when NODE_ENV is production" },
  )
  .refine(
    ({ NODE_ENV, RESEND_BASE_URL }) =>
      NODE_ENV !== "production" || RESEND_BASE_URL === "https://api.resend.com",
    { path: ["RESEND_BASE_URL"], message: "Must not be set when NODE_ENV is production" },
  )
  .refine(
    ({ NODE_ENV, OPENAI_BASE_URL }) => NODE_ENV !== "production" || !OPENAI_BASE_URL,
    { path: ["OPENAI_BASE_URL"], message: "Must not be set when NODE_ENV is production" },
  )
  .refine(
    ({ NODE_ENV, PUSH_TEST_ORIGIN }) => NODE_ENV !== "production" || !PUSH_TEST_ORIGIN,
    {
      path: ["PUSH_TEST_ORIGIN"],
      message: "Must not be set when NODE_ENV is production",
    },
  );

export type Env = z.output<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  return parseEnv(envSchema, source);
}
