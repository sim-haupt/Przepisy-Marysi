import { DEVICE_SESSION_LIFETIME_MS } from "@przepisy/database";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Env } from "../env";

/** The session cookie of an authorized device. JavaScript in the page cannot read it. */
export function deviceCookie({ NODE_ENV }: Pick<Env, "NODE_ENV">) {
  // Browsers accept a "__Host-" cookie only over HTTPS and only for exactly this host.
  // Local development has no HTTPS.
  const secure = NODE_ENV === "production";
  const name = secure ? "__Host-device" : "device";

  return {
    read: (request: FastifyRequest) => request.cookies[name],
    write: (reply: FastifyReply, token: string) =>
      reply.setCookie(name, token, {
        httpOnly: true,
        secure,
        // Never sent with a request that another site started.
        sameSite: "strict",
        path: "/",
        maxAge: DEVICE_SESSION_LIFETIME_MS / 1000,
      }),
  };
}
