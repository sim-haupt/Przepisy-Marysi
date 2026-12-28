import rateLimit from "@fastify/rate-limit";
import { authenticateDevice, type Database } from "@przepisy/database";
import { deviceTokenSchema } from "@przepisy/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Env } from "../env";
import { AppError } from "../lib/app-error";
import { deviceCookie } from "../lib/device-cookie";
import { createRateLimit } from "../lib/rate-limit";

declare module "fastify" {
  interface FastifyContextConfig {
    /** Lets every caller use the route. Without it, only authorized devices can. */
    access?: "public";
  }
  interface FastifyRequest {
    /** The authorized device. Null on public routes. */
    deviceId: string | null;
  }
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const DEVICE_REQUESTS_PER_MINUTE = 600;
const ANONYMOUS_REQUESTS_PER_MINUTE = 120;

/**
 * Closes the whole API to unauthorized devices, including addresses that do not exist. A
 * new route is protected without doing anything. Register this before any route.
 */
export async function protectRoutes(
  app: FastifyInstance,
  {
    env,
    database,
  }: { env: Pick<Env, "NODE_ENV" | "WEB_ORIGIN">; database: Pick<Database, "client"> },
) {
  const cookie = deviceCookie(env);
  await app.register(rateLimit, { global: false });
  const limitAnonymous = createRateLimit(app, "anonymous", ANONYMOUS_REQUESTS_PER_MINUTE);
  // Counted per device, so strangers cannot use up the requests of the owner.
  const limitDevice = createRateLimit(
    app,
    "device",
    DEVICE_REQUESTS_PER_MINUTE,
    (request) => request.deviceId ?? "",
  );

  async function authenticate(request: FastifyRequest) {
    const token = deviceTokenSchema.safeParse(cookie.read(request));
    if (!token.success) return null;
    try {
      const device = await authenticateDevice(database.client, token.data);
      return device && { ...device, token: token.data };
    } catch (cause) {
      // An outage must not look like a revoked device.
      throw new AppError("DATABASE_UNAVAILABLE", "The device could not be checked", {
        cause,
      });
    }
  }

  app.decorateRequest("deviceId", null);
  app.addHook("onRequest", async (request, reply) => {
    // Browsers name the site that sent a request in this header, and pages cannot change
    // it. Together with the SameSite cookie, this stops cross-site request forgery.
    if (
      !SAFE_METHODS.has(request.method) &&
      !env.WEB_ORIGIN.includes(request.headers.origin ?? "")
    ) {
      throw new AppError("FORBIDDEN", "The request does not come from the web app");
    }

    if (request.routeOptions.config?.access === "public") {
      return limitAnonymous(request, reply);
    }

    const device = await authenticate(request);
    if (!device) {
      await limitAnonymous(request, reply);
      throw new AppError("DEVICE_NOT_AUTHORIZED", "This device is not authorized");
    }
    request.deviceId = device.deviceId;
    await limitDevice(request, reply);
    if (device.renewed) cookie.write(reply, device.token);
  });
}
