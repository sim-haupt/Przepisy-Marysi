import type { FastifyServerOptions } from "fastify";
import type { Env } from "../env";

/** JSON lines in production, readable text in development. */
export function loggerOptions(
  env: Pick<Env, "NODE_ENV" | "LOG_LEVEL">,
): NonNullable<FastifyServerOptions["logger"]> {
  return {
    level: env.LOG_LEVEL,
    redact: [
      "req.headers.authorization",
      "req.headers.cookie",
      'res.headers["set-cookie"]',
    ],
    ...(env.NODE_ENV === "development" && {
      transport: {
        target: "pino-pretty",
        options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" },
      },
    }),
  };
}
