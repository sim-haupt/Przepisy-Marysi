import Fastify from "fastify";
import { expect, it } from "vitest";
import { loggerOptions } from "../src/lib/logger";

it("removes credentials from logged request headers", async () => {
  const log: string[] = [];
  const options = loggerOptions({ NODE_ENV: "production", LOG_LEVEL: "info" });
  const app = Fastify({
    logger: {
      ...(options as object),
      stream: { write: (line: string) => void log.push(line) },
    },
  });
  app.log.info({
    req: { headers: { authorization: "Bearer abc123", cookie: "device=xyz789" } },
  });
  // The default request serializer omits headers. A child without it logs them.
  app.log.child({}, { serializers: { req: (value: unknown) => value } }).info({
    req: { headers: { authorization: "Bearer abc123", cookie: "device=xyz789" } },
  });
  await app.close();

  expect(log.join("")).toContain("[Redacted]");
  expect(log.join("")).not.toMatch(/abc123|xyz789/);
});
