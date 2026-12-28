import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { AppError } from "./app-error";

export type RateLimit = (request: FastifyRequest, reply: FastifyReply) => Promise<void>;

/**
 * Allows `perMinute` requests for each key and rejects the rest with RATE_LIMITED. Counts
 * are kept in memory, which is right for the single instance of this API.
 */
export function createRateLimit(
  app: FastifyInstance,
  name: string,
  perMinute: number,
  key: (request: FastifyRequest) => string = (request) => request.ip,
): RateLimit {
  const check = app.createRateLimit({
    max: perMinute,
    timeWindow: 60_000,
    keyGenerator: (request) => `${name}:${key(request)}`,
  });
  return async (request, reply) => {
    const result = await check(request);
    if (result.isAllowed || !result.isExceeded) return;
    reply.header("retry-after", result.ttlInSeconds);
    throw new AppError("RATE_LIMITED", "Too many requests");
  };
}
