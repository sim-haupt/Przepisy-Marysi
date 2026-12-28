import type { FastifyRequest, FastifyServerOptions } from "fastify";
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
    serializers: {
      // Without what follows the "?", because it can be what the user searches for.
      req: ({ method, url, host, ip }: Partial<FastifyRequest>) => ({
        method,
        url: url?.split("?", 1)[0],
        host,
        remoteAddress: ip,
      }),
    },
    ...(env.NODE_ENV === "development" && {
      transport: {
        target: "pino-pretty",
        options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" },
      },
    }),
  };
}
