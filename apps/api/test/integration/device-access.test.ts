import {
  createSetupToken,
  DEVICE_SESSION_LIFETIME_MS,
  DEVICE_SESSION_RENEWAL_MS,
  listDevices,
  revokeAllDevices,
  revokeDevice,
  SETUP_TOKEN_LIFETIME_MS,
} from "@przepisy/database";
import { useTestDatabase } from "@przepisy/database/testing";
import { errorResponseSchema } from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import type { Env } from "../../src/env";
import { noPhotos } from "../helpers";

const db = useTestDatabase();
const ORIGIN = "https://przepisy.example";
const COOKIE = "__Host-device";
const ago = (ms: number) => new Date(Date.now() - ms);

let app: FastifyInstance;
let log: string[];

async function build(NODE_ENV: Env["NODE_ENV"] = "production", client = db.client) {
  log = [];
  app = await buildApp({
    ...noPhotos(client),
    env: { NODE_ENV, WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 1 },
    database: { client, ping: () => Promise.resolve() },
    logger: { level: "trace", stream: { write: (line: string) => void log.push(line) } },
  });
  // Stand-ins for new routes, such as those of later phases. They ask for nothing special, as a route whose author forgot about access would.
  app.get("/photographs/1", () => "private photograph");
  app.post("/dish-pictures", () => "started");
  return app;
}

beforeEach(async () => {
  await db.client.setupToken.deleteMany();
  await db.client.authorizedDevice.deleteMany();
  await build();
});
afterEach(() => app.close());

function activate(token: unknown, headers: Record<string, string> = { origin: ORIGIN }) {
  return app.inject({
    method: "POST",
    url: "/device-session",
    headers,
    payload: { token },
  });
}

/** Authorizes a device through the API and returns its cookie. */
async function authorize(linkCreatedAt = new Date()) {
  const { token: linkToken } = await createSetupToken(db.client, "Tablet", linkCreatedAt);
  const response = await activate(linkToken);
  expect(response.statusCode).toBe(200);
  const cookie = response.cookies[0]!;
  const [device] = await listDevices(db.client);
  return {
    linkToken,
    response,
    cookie,
    id: device!.id,
    cookies: { [cookie.name]: cookie.value },
  };
}

const errorCode = (response: { json: () => unknown }) =>
  errorResponseSchema.parse(response.json()).error.code;

describe("an authorized device", () => {
  it("gets a cookie that scripts and other sites cannot use", async () => {
    const { response, cookie } = await authorize();
    expect(cookie).toMatchObject({
      name: COOKIE,
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
      path: "/",
      maxAge: DEVICE_SESSION_LIFETIME_MS / 1000,
    });
    expect(cookie.domain).toBeUndefined();
    expect(response.body).not.toContain(cookie.value);
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("can use every endpoint", async () => {
    const { cookies } = await authorize();
    const session = await app.inject({ url: "/device-session", cookies });
    expect(session.json()).toEqual({ status: "authorized" });
    const photo = await app.inject({ url: "/photographs/1", cookies });
    expect(photo.body).toBe("private photograph");
    expect(photo.headers["cache-control"]).toBe("no-store");
    const job = await app.inject({
      method: "POST",
      url: "/dish-pictures",
      cookies,
      headers: { origin: ORIGIN },
    });
    expect(job.body).toBe("started");
    const missing = await app.inject({ url: "/nothing-here", cookies });
    expect(missing.statusCode).toBe(404);
  });

  it("gets a longer cookie after a day, with the same token", async () => {
    const { cookies, cookie } = await authorize();
    const quiet = await app.inject({ url: "/device-session", cookies });
    expect(quiet.cookies).toEqual([]);

    await db.client.deviceSession.updateMany({
      data: { lastUsedAt: ago(DEVICE_SESSION_RENEWAL_MS) },
    });
    const renewed = await app.inject({ url: "/device-session", cookies });
    expect(renewed.cookies).toEqual([cookie]);
  });

  it("works without HTTPS in development, with a separate cookie", async () => {
    await app.close();
    await build("development");
    const { cookie, cookies } = await authorize();
    expect(cookie).toMatchObject({ name: "device", httpOnly: true, sameSite: "Strict" });
    expect(cookie.secure).toBeUndefined();
    expect((await app.inject({ url: "/device-session", cookies })).statusCode).toBe(200);
  });
});

describe("an unauthorized device", () => {
  it.each([
    ["GET", "/device-session"],
    ["GET", "/photographs/1"],
    ["HEAD", "/photographs/1"],
    ["POST", "/dish-pictures"],
    ["POST", "/recognitions"],
    ["GET", "/nothing-here"],
  ] as const)("cannot use %s %s", async (method, url) => {
    const headers = { origin: ORIGIN };
    const response = await app.inject({ method, url, headers });
    expect(response.statusCode).toBe(401);
    expect(response.body).not.toContain("private");
    if (method !== "HEAD") expect(errorCode(response)).toBe("DEVICE_NOT_AUTHORIZED");
  });

  it.each([
    ["no random token", "x"],
    ["an unknown token", "A".repeat(43)],
    ["SQL", "' OR 1=1 --"],
  ])("is not helped by a cookie with %s", async (_name, value) => {
    const response = await app.inject({
      url: "/photographs/1",
      cookies: { [COOKIE]: value },
    });
    expect(response.statusCode).toBe(401);
  });

  it("cannot use a setup token as a session", async () => {
    const { token } = await createSetupToken(db.client, "Tablet");
    const response = await app.inject({
      url: "/device-session",
      cookies: { [COOKIE]: token },
    });
    expect(response.statusCode).toBe(401);
  });

  it("can still read the health of the API", async () => {
    expect((await app.inject("/health")).statusCode).toBe(200);
  });
});

describe("a setup link", () => {
  it("works once", async () => {
    const { linkToken } = await authorize();
    const again = await activate(linkToken);
    expect(again.statusCode).toBe(410);
    expect(errorCode(again)).toBe("SETUP_LINK_INVALID");
    expect(again.cookies).toEqual([]);
  });

  it("authorizes one device when it is opened on several at once", async () => {
    const { token } = await createSetupToken(db.client, "Tablet");
    const responses = await Promise.all(Array.from({ length: 8 }, () => activate(token)));
    const statuses = responses.map((response) => response.statusCode).sort();
    expect(statuses).toEqual([200, ...Array<number>(7).fill(410)]);
    expect(await listDevices(db.client)).toHaveLength(1);
  });

  it("expires, and does not say why it fails", async () => {
    const old = await createSetupToken(db.client, "Tablet", ago(SETUP_TOKEN_LIFETIME_MS));
    const expired = await activate(old.token);
    const unknown = await activate("A".repeat(43));
    for (const response of [expired, unknown]) {
      expect(response.statusCode).toBe(410);
      expect(response.cookies).toEqual([]);
    }
    const withoutId = (body: string) => body.replace(/"requestId":"[^"]+"/, "");
    expect(withoutId(expired.body)).toBe(withoutId(unknown.body));
  });

  it("rejects a request without a proper token", async () => {
    for (const token of [undefined, "", "short", 1, ["A".repeat(43)], "ą".repeat(43)]) {
      const response = await activate(token);
      expect(response.statusCode).toBe(400);
      expect(errorCode(response)).toBe("VALIDATION_FAILED");
    }
  });
});

describe("a session that has ended", () => {
  it("is rejected after the device is revoked", async () => {
    const { cookies, id } = await authorize();
    await revokeDevice(db.client, id);
    const response = await app.inject({ url: "/photographs/1", cookies });
    expect(response.statusCode).toBe(401);
    expect(errorCode(response)).toBe("DEVICE_NOT_AUTHORIZED");
  });

  it("is rejected after all devices are revoked", async () => {
    const { cookies } = await authorize();
    await revokeAllDevices(db.client);
    expect((await app.inject({ url: "/device-session", cookies })).statusCode).toBe(401);
  });

  it("is rejected after it expires, even when the browser keeps the cookie", async () => {
    const { cookies } = await authorize();
    await db.client.deviceSession.updateMany({
      data: { createdAt: ago(2000), expiresAt: ago(1000) },
    });
    const response = await app.inject({ url: "/device-session", cookies });
    expect(response.statusCode).toBe(401);
    expect(response.cookies).toEqual([]);
  });
});

describe("requests from other sites", () => {
  it.each([
    ["another site", { origin: "https://evil.example" }],
    ["a hidden origin", { origin: "null" }],
    ["no origin", {}],
  ])("cannot change anything: %s", async (_name, headers) => {
    const { cookies } = await authorize();
    const job = await app.inject({
      method: "POST",
      url: "/recognitions",
      cookies,
      headers,
    });
    expect(job.statusCode).toBe(403);
    expect(errorCode(job)).toBe("FORBIDDEN");

    const { token } = await createSetupToken(db.client, "Telefon");
    expect((await activate(token, headers)).statusCode).toBe(403);
    // The link was not used up.
    expect((await activate(token)).statusCode).toBe(200);
  });
});

describe("too many requests", () => {
  it("limits attempts to redeem links", async () => {
    let response = await activate("A".repeat(43));
    for (let i = 0; i < 20; i++) response = await activate("A".repeat(43));
    expect(response.statusCode).toBe(429);
    expect(errorCode(response)).toBe("RATE_LIMITED");
    expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("from strangers do not lock out an authorized device", async () => {
    const { cookies } = await authorize();
    let stranger = await app.inject("/photographs/1");
    for (let i = 0; i < 120; i++) stranger = await app.inject("/photographs/1");
    expect(stranger.statusCode).toBe(429);
    expect((await app.inject({ url: "/photographs/1", cookies })).statusCode).toBe(200);
  });

  it("are counted by the address that the proxy saw, not one the caller made up", async () => {
    const request = (forwarded: string) =>
      app.inject({ url: "/device-session", headers: { "x-forwarded-for": forwarded } });
    for (let i = 0; i < 120; i++) await request(`10.0.0.${i}, 203.0.113.7`);
    expect((await request("10.9.9.9, 203.0.113.7")).statusCode).toBe(429);
    expect((await request("10.9.9.9, 203.0.113.8")).statusCode).toBe(401);
  });

  it("are limited for an authorized device too", async () => {
    const { cookies } = await authorize();
    const statuses = new Set<number>();
    for (let i = 0; i <= 600; i++) {
      statuses.add((await app.inject({ url: "/device-session", cookies })).statusCode);
    }
    expect([...statuses]).toEqual([200, 429]);
  });
});

describe("a database outage", () => {
  it("is not mistaken for a revoked device", async () => {
    const { cookies } = await authorize();
    await app.close();
    const broken = {
      deviceSession: { findUnique: () => Promise.reject(new Error("no connection")) },
    } as unknown as typeof db.client;
    await build("production", broken);
    const response = await app.inject({ url: "/device-session", cookies });
    expect(response.statusCode).toBe(503);
    expect(errorCode(response)).toBe("DATABASE_UNAVAILABLE");
  });
});

describe("logs", () => {
  it("never contain a setup or session token", async () => {
    const { linkToken, cookie, cookies } = await authorize();
    await activate(linkToken);
    await app.inject({ url: "/nothing-here", cookies });
    // Broken JSON, whose error message could quote the body.
    const broken = await app.inject({
      method: "POST",
      url: "/device-session",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      payload: `{"token": ${linkToken}`,
    });
    expect(broken.statusCode).toBe(400);
    expect(broken.body).not.toContain(linkToken.slice(0, 8));

    const text = log.join("");
    expect(text).toContain("device authorized");
    expect(text).not.toContain(linkToken.slice(0, 8));
    expect(text).not.toContain(cookie.value.slice(0, 8));
  });
});
