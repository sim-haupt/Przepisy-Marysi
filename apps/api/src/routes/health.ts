import type { Database } from "@przepisy/database";
import { healthEndpoint } from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { AppError } from "../lib/app-error";
import type { ZodTypeProvider } from "../plugins/validation";

export function healthRoutes(app: FastifyInstance, database: Pick<Database, "ping">) {
  app.withTypeProvider<ZodTypeProvider>().route({
    method: healthEndpoint.method,
    url: healthEndpoint.path,
    schema: { response: { 200: healthEndpoint.response } },
    handler: async (_request, reply) => {
      try {
        await database.ping();
      } catch (cause) {
        throw new AppError("DATABASE_UNAVAILABLE", "The database does not respond", {
          cause,
        });
      }
      reply.header("cache-control", "no-store");
      return {
        status: "ok" as const,
        database: "up" as const,
        timestamp: new Date().toISOString(),
      };
    },
  });
}
