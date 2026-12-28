import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import type { Database } from "@przepisy/database";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import type { Env } from "./env";
import { handleErrors } from "./plugins/error-handler";
import { useZodSchemas } from "./plugins/validation";
import { healthRoutes } from "./routes/health";

export interface AppOptions {
  env: Pick<Env, "WEB_ORIGIN">;
  database: Pick<Database, "ping">;
  logger: FastifyServerOptions["logger"];
}

/** Builds the API without starting it, so tests can send requests to it directly. */
export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false,
    genReqId: () => randomUUID(),
  });

  useZodSchemas(app);
  handleErrors(app);

  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-request-id", request.id);
  });
  await app.register(helmet);
  await app.register(cors, {
    origin: options.env.WEB_ORIGIN,
    exposedHeaders: ["x-request-id"],
  });

  healthRoutes(app, options.database);

  return app;
}
