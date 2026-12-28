import type { Database } from "@przepisy/database";
import { errorResponseSchema, healthResponseSchema } from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { buildApp } from "../src/app";
import { AppError } from "../src/lib/app-error";
import type { ZodTypeProvider } from "../src/plugins/validation";
import { noPhotos } from "./helpers";

const ORIGIN = "http://localhost:3000";
/** Routes in these tests are about something else than access. */
const config = { access: "public" } as const;
const headers = { origin: ORIGIN };
let app: FastifyInstance;

// Nothing here has a session cookie, so the client is never used.
const client = {} as Database["client"];

async function build({ ping = () => Promise.resolve(), log = [] as string[] } = {}) {
  app = await buildApp({
    ...noPhotos(client),
    env: { NODE_ENV: "test", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 1 },
    database: { ping, client },
    logger: { level: "info", stream: { write: (line: string) => void log.push(line) } },
  });
  return app;
}

afterEach(() => app.close());

describe("GET /health", () => {
  it("reports a working API and database", async () => {
    const response = await (await build()).inject("/health");
    expect(response.statusCode).toBe(200);
    expect(healthResponseSchema.parse(response.json()).database).toBe("up");
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("answers 503 when the database is down, and hides the reason", async () => {
    const log: string[] = [];
    const ping = () => Promise.reject(new Error("connect to secret-host failed"));
    const response = await (await build({ ping, log })).inject("/health");
    expect(response.statusCode).toBe(503);
    const { error } = errorResponseSchema.parse(response.json());
    expect(error.code).toBe("DATABASE_UNAVAILABLE");
    expect(response.body).not.toContain("secret-host");
    expect(log.join("")).toContain("secret-host");
  });
});

describe("error handling", () => {
  it("uses the common error format", async () => {
    await build();
    app.get("/missing", { config }, () => {
      throw new AppError("NOT_FOUND", "Not there");
    });
    const response = await app.inject("/missing");
    expect(response.statusCode).toBe(404);
    const { error } = errorResponseSchema.parse(response.json());
    expect(error.code).toBe("NOT_FOUND");
    expect(error.requestId).toBe(response.headers["x-request-id"]);
  });

  it("logs an unexpected failure but does not send its details", async () => {
    const log: string[] = [];
    await build({ log });
    app.get("/broken", { config }, () => {
      throw new Error("password is hunter2");
    });
    const response = await app.inject("/broken");
    expect(response.statusCode).toBe(500);
    expect(errorResponseSchema.parse(response.json()).error.code).toBe("INTERNAL_ERROR");
    expect(response.body).not.toContain("hunter2");
    const entry = log
      .map((line) => JSON.parse(line) as { level: number; reqId?: string })
      .find(({ level }) => level === 50);
    expect(entry?.reqId).toBe(response.headers["x-request-id"]);
  });

  it("answers malformed JSON with 400", async () => {
    await build();
    app.post("/echo", { config }, (request) => request.body);
    const response = await app.inject({
      method: "POST",
      url: "/echo",
      headers: { ...headers, "content-type": "application/json" },
      payload: "{oops",
    });
    expect(response.statusCode).toBe(400);
    expect(errorResponseSchema.parse(response.json()).error.code).toBe("BAD_REQUEST");
  });
});

describe("Zod schemas on routes", () => {
  async function buildWithRoute() {
    await build();
    app.withTypeProvider<ZodTypeProvider>().post(
      "/items",
      {
        config,
        schema: {
          body: z.object({ name: z.string().trim().min(1) }),
          response: { 200: z.object({ name: z.string() }) },
        },
      },
      (request) => ({ name: request.body.name, internal: "secret" }),
    );
    return app;
  }

  it("lists what is wrong with an invalid request", async () => {
    const response = await (
      await buildWithRoute()
    ).inject({ method: "POST", url: "/items", headers, payload: { name: "" } });
    expect(response.statusCode).toBe(400);
    const { error } = errorResponseSchema.parse(response.json());
    expect(error.code).toBe("VALIDATION_FAILED");
    expect(error.issues?.[0]?.path).toBe("name");
  });

  it("passes on the parsed value and drops undeclared response fields", async () => {
    const response = await (
      await buildWithRoute()
    ).inject({ method: "POST", url: "/items", headers, payload: { name: "  Żurek " } });
    expect(response.json()).toEqual({ name: "Żurek" });
  });
});

describe("CORS", () => {
  it("allows only the configured web origin, and never with cookies", async () => {
    await build();
    const allowed = await app.inject({ url: "/health", headers });
    expect(allowed.headers["access-control-allow-origin"]).toBe(ORIGIN);
    expect(allowed.headers["access-control-allow-credentials"]).toBeUndefined();
    for (const origin of ["https://evil.example", "null", `${ORIGIN}.evil.example`]) {
      const other = await app.inject({ url: "/health", headers: { origin } });
      expect(other.headers["access-control-allow-origin"]).toBeUndefined();
    }
  });
});
