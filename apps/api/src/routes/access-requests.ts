import {
  authenticateDevice,
  createAccessRequest,
  type Database,
  deleteWaitingRequest,
  findWaitingRequest,
  grantAccess,
} from "@przepisy/database";
import {
  accessRequestEndpoint,
  deviceTokenSchema,
  GRANT_PATH,
  grantAccessEndpoint,
  requestAccessEndpoint,
} from "@przepisy/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Env } from "../env";
import type { SendAccessEmail } from "../lib/access-email";
import { AppError } from "../lib/app-error";
import { deviceCookie } from "../lib/device-cookie";
import { createRateLimit } from "../lib/rate-limit";
import type { ZodTypeProvider } from "../plugins/validation";

const REQUESTS_PER_MINUTE = 10;
const GRANTS_PER_MINUTE = 20;

/** For devices without access, so all of these routes are public. */
export function accessRequestRoutes(
  app: FastifyInstance,
  {
    env,
    database,
    sendAccessEmail,
  }: {
    env: Pick<Env, "NODE_ENV" | "WEB_ORIGIN">;
    database: Pick<Database, "client">;
    /** Missing without the settings for email. */
    sendAccessEmail?: SendAccessEmail | undefined;
  },
) {
  const { client } = database;
  const cookie = deviceCookie(env);
  const limitRequests = createRateLimit(app, "access-request", REQUESTS_PER_MINUTE);
  const limitGrants = createRateLimit(app, "grant", GRANTS_PER_MINUTE);
  const routes = app.withTypeProvider<ZodTypeProvider>();

  const readToken = (request: FastifyRequest) =>
    deviceTokenSchema.safeParse(cookie.read(request)).data;

  routes.route({
    method: requestAccessEndpoint.method,
    url: requestAccessEndpoint.path,
    config: { access: "public" },
    schema: {
      body: requestAccessEndpoint.body,
      response: { 200: requestAccessEndpoint.response },
    },
    onRequest: limitRequests,
    handler: async (request, reply) => {
      if (!sendAccessEmail) {
        throw new AppError(
          "ACCESS_REQUESTS_UNAVAILABLE",
          "ADMIN_EMAIL or RESEND_API_KEY is not set",
        );
      }
      const { name } = request.body;
      const created = await createAccessRequest(client, name);
      if (!created) throw new AppError("RATE_LIMITED", "Too many requests wait");

      try {
        const link = `${env.WEB_ORIGIN[0]!}${GRANT_PATH}#${created.approvalToken}`;
        await sendAccessEmail({ name, link });
      } catch (cause) {
        await deleteWaitingRequest(client, created.id);
        throw new AppError("EMAIL_NOT_SENT", "The email could not be sent", { cause });
      }

      // Asked again, for example because the email got lost. Only the new link counts.
      const token = readToken(request);
      const earlier = token && (await findWaitingRequest(client, token));
      if (earlier) await deleteWaitingRequest(client, earlier.id);
      cookie.write(reply, created.deviceToken);
      request.log.info("access requested");
      return { status: "waiting" as const, name };
    },
  });

  routes.route({
    method: accessRequestEndpoint.method,
    url: accessRequestEndpoint.path,
    config: { access: "public" },
    schema: { response: { 200: accessRequestEndpoint.response } },
    handler: async (request, reply) => {
      const token = readToken(request);
      if (!token) return { status: "none" as const };
      const waiting = await findWaitingRequest(client, token);
      if (waiting) return { status: "waiting" as const, name: waiting.name };
      const device = await authenticateDevice(client, token);
      if (device?.renewed) cookie.write(reply, token);
      return { status: device ? ("granted" as const) : ("none" as const) };
    },
  });

  routes.route({
    method: grantAccessEndpoint.method,
    url: grantAccessEndpoint.path,
    config: { access: "public" },
    schema: {
      body: grantAccessEndpoint.body,
      response: { 200: grantAccessEndpoint.response },
    },
    onRequest: limitGrants,
    handler: async (request) => {
      const granted = await grantAccess(client, request.body.token);
      if (!granted) throw new AppError("GRANT_LINK_INVALID", "The link cannot be used");
      request.log.info("access granted");
      return granted;
    },
  });
}
