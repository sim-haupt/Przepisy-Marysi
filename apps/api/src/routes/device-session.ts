import { type Database, redeemSetupToken } from "@przepisy/database";
import { activateDeviceEndpoint, deviceSessionEndpoint } from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import type { Env } from "../env";
import { AppError } from "../lib/app-error";
import { deviceCookie } from "../lib/device-cookie";
import { createRateLimit } from "../lib/rate-limit";
import type { ZodTypeProvider } from "../plugins/validation";

const ACTIVATIONS_PER_MINUTE = 20;

export function deviceSessionRoutes(
  app: FastifyInstance,
  { env, database }: { env: Pick<Env, "NODE_ENV">; database: Pick<Database, "client"> },
) {
  const cookie = deviceCookie(env);
  const limitActivations = createRateLimit(app, "activation", ACTIVATIONS_PER_MINUTE);
  const routes = app.withTypeProvider<ZodTypeProvider>();

  // The guard in plugins/device-access.ts has already rejected unauthorized devices.
  routes.route({
    method: deviceSessionEndpoint.method,
    url: deviceSessionEndpoint.path,
    schema: { response: { 200: deviceSessionEndpoint.response } },
    handler: () => ({ status: "authorized" as const }),
  });

  routes.route({
    method: activateDeviceEndpoint.method,
    url: activateDeviceEndpoint.path,
    config: { access: "public" },
    schema: {
      body: activateDeviceEndpoint.body,
      response: { 200: activateDeviceEndpoint.response },
    },
    onRequest: limitActivations,
    handler: async (request, reply) => {
      const session = await redeemSetupToken(database.client, request.body.token);
      if (!session) {
        throw new AppError("SETUP_LINK_INVALID", "The setup link cannot be used");
      }
      cookie.write(reply, session.token);
      request.log.info("device authorized");
      return { status: "authorized" as const };
    },
  });
}
