import {
  ACCESS_REQUEST_LIFETIME_MS,
  listDevices,
  MAX_WAITING_REQUESTS_PER_DAY,
  revokeAllDevices,
} from "@przepisy/database";
import { useTestDatabase } from "@przepisy/database/testing";
import { errorResponseSchema } from "@przepisy/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import type { AccessEmail, SendAccessEmail } from "../../src/lib/access-email";
import { noPhotos } from "../helpers";

const db = useTestDatabase();
const ORIGIN = "https://przepisy.example";
type Cookies = Record<string, string>;

let app: FastifyInstance;
let sent: AccessEmail[];
let log: string[];
let mailIsDown: boolean;

async function build(
  sendAccessEmail: SendAccessEmail | undefined = (email) => {
    if (mailIsDown) return Promise.reject(new Error("mail is down"));
    sent.push(email);
    return Promise.resolve();
  },
) {
  app = await buildApp({
    ...noPhotos(db.client),
    env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 1 },
    database: { client: db.client, ping: () => Promise.resolve() },
    sendAccessEmail,
    logger: { level: "trace", stream: { write: (line: string) => void log.push(line) } },
  });
}

beforeEach(async () => {
  [sent, log, mailIsDown] = [[], [], false];
  await db.client.accessRequest.deleteMany();
  await db.client.authorizedDevice.deleteMany();
  await build();
});
afterEach(() => app.close());

const post = (url: string, payload: object, cookies: Cookies = {}, origin = ORIGIN) =>
  app.inject({ method: "POST", url, payload, cookies, headers: { origin } });
const ask = (name: unknown = "Maria", cookies?: Cookies) =>
  post("/access-request", { name }, cookies);
const grant = (token: string) => post("/access-request/grant", { token });

async function askAndRemember(cookies?: Cookies): Promise<Cookies> {
  const response = await ask("Maria", cookies);
  expect(response.json()).toEqual({ status: "waiting", name: "Maria" });
  const [cookie] = response.cookies;
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict" });
  return { [cookie!.name]: cookie!.value };
}

const tokenInEmail = (index = -1) => {
  const { link } = sent.at(index)!;
  expect(link).toMatch(/^https:\/\/przepisy\.example\/dostep#[\w-]{43}$/);
  return link.split("#")[1]!;
};
const status = async (cookies: Cookies) =>
  (await app.inject({ url: "/access-request", cookies })).json<{ status: string }>()
    .status;
const mayRead = async (cookies: Cookies) =>
  (await app.inject({ url: "/device-session", cookies })).statusCode === 200;
const errorCode = (response: { json: () => unknown }) =>
  errorResponseSchema.parse(response.json()).error.code;

describe("asking for access", () => {
  it("opens nothing until the owner grants it, and then stays open", async () => {
    const cookies = await askAndRemember();
    expect(sent).toMatchObject([{ name: "Maria" }]);
    expect(await status(cookies)).toBe("waiting");
    expect(await mayRead(cookies)).toBe(false);

    const granted = await grant(tokenInEmail());
    expect(granted.json()).toEqual({ name: "Maria" });
    // The owner's own browser gets nothing.
    expect(granted.cookies).toEqual([]);
    expect(await status(cookies)).toBe("granted");
    expect(await mayRead(cookies)).toBe(true);
    expect(await listDevices(db.client)).toMatchObject([
      { name: "Maria", state: "active" },
    ]);
  });

  it("gives access to one device only once, also with several clicks", async () => {
    await askAndRemember();
    const token = tokenInEmail();
    const answers = await Promise.all(Array.from({ length: 5 }, () => grant(token)));
    expect(answers.map(({ statusCode }) => statusCode)).toEqual(Array(5).fill(200));
    expect(await listDevices(db.client)).toHaveLength(1);
  });

  it("does not give access to other devices that wait", async () => {
    const first = await askAndRemember();
    const second = await askAndRemember();
    await grant(tokenInEmail(0));
    expect(await mayRead(first)).toBe(true);
    expect(await mayRead(second)).toBe(false);
  });

  it("can be repeated, and only the newest email counts", async () => {
    const cookies = await askAndRemember();
    const again = await askAndRemember(cookies);
    expect((await grant(tokenInEmail(0))).statusCode).toBe(410);
    expect((await grant(tokenInEmail(1))).statusCode).toBe(200);
    expect(await mayRead(cookies)).toBe(false);
    expect(await mayRead(again)).toBe(true);
  });

  it("keeps nothing when the email cannot be sent", async () => {
    const cookies = await askAndRemember();
    mailIsDown = true;
    const response = await ask("Maria", cookies);
    expect(response.statusCode).toBe(503);
    expect(errorCode(response)).toBe("EMAIL_NOT_SENT");
    expect(response.cookies).toEqual([]);
    expect(await db.client.accessRequest.count()).toBe(1);
    // The earlier email still works.
    await grant(tokenInEmail());
    expect(await mayRead(cookies)).toBe(true);
  });

  it("is refused without the settings for email", async () => {
    await app.close();
    app = await buildApp({
      ...noPhotos(db.client),
      env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 1 },
      database: { client: db.client, ping: () => Promise.resolve() },
      logger: false,
    });
    expect(errorCode(await ask())).toBe("ACCESS_REQUESTS_UNAVAILABLE");
  });

  it.each([[""], ["  "], ["a".repeat(61)], ["Maria\nhttps://evil.example"], [1]])(
    "rejects the name %j",
    async (name) => {
      expect((await ask(name)).statusCode).toBe(400);
      expect(sent).toEqual([]);
    },
  );
});

describe("the link in the email", () => {
  it("does not let a revoked device in again", async () => {
    const cookies = await askAndRemember();
    await grant(tokenInEmail());
    await revokeAllDevices(db.client);
    await grant(tokenInEmail());
    expect(await mayRead(cookies)).toBe(false);
    expect(await status(cookies)).toBe("none");
  });

  it("stops working when all access is ended", async () => {
    const cookies = await askAndRemember();
    await revokeAllDevices(db.client);
    expect(errorCode(await grant(tokenInEmail()))).toBe("GRANT_LINK_INVALID");
    expect(await status(cookies)).toBe("none");
  });

  it("expires", async () => {
    const cookies = await askAndRemember();
    const past = new Date(Date.now() - ACCESS_REQUEST_LIFETIME_MS);
    await db.client.accessRequest.updateMany({
      data: { createdAt: past, expiresAt: new Date() },
    });
    expect((await grant(tokenInEmail())).statusCode).toBe(410);
    expect(await status(cookies)).toBe("none");
  });

  it("cannot be replaced by the token of the device that asks", async () => {
    const cookies = await askAndRemember();
    expect((await grant(Object.values(cookies)[0]!)).statusCode).toBe(410);
    expect(await mayRead(cookies)).toBe(false);
  });
});

describe("protection against strangers", () => {
  it("limits the emails of one address and of a day", async () => {
    for (let i = 0; i < 10; i++) await ask();
    const tooFast = await ask();
    expect(errorCode(tooFast)).toBe("RATE_LIMITED");

    await db.client.accessRequest.createMany({
      data: Array.from({ length: MAX_WAITING_REQUESTS_PER_DAY - 10 }, (_, i) => ({
        name: "Ktoś",
        deviceTokenHash: `${i}`.padStart(64, "a"),
        approvalTokenHash: `${i}`.padStart(64, "b"),
        expiresAt: new Date(Date.now() + 60_000),
      })),
    });
    const elsewhere = await app.inject({
      method: "POST",
      url: "/access-request",
      payload: { name: "Maria" },
      headers: { origin: ORIGIN, "x-forwarded-for": "203.0.113.9" },
    });
    expect(errorCode(elsewhere)).toBe("RATE_LIMITED");
    expect(sent).toHaveLength(10);
  });

  it("limits guesses of the link", async () => {
    for (let i = 0; i < 20; i++) await grant("A".repeat(43));
    expect((await grant("A".repeat(43))).statusCode).toBe(429);
  });

  it("accepts nothing from other sites", async () => {
    const evil = "https://evil.example";
    expect((await post("/access-request", { name: "X" }, {}, evil)).statusCode).toBe(403);
    await askAndRemember();
    const token = tokenInEmail();
    expect((await post("/access-request/grant", { token }, {}, evil)).statusCode).toBe(
      403,
    );
  });

  it("writes no token into the log", async () => {
    const cookies = await askAndRemember();
    await status(cookies);
    await grant(tokenInEmail());
    const text = log.join("");
    expect(text).toContain("access granted");
    expect(text).not.toContain(tokenInEmail().slice(0, 8));
    expect(text).not.toContain(Object.values(cookies)[0]!.slice(0, 8));
  });
});
