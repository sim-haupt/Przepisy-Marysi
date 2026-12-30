import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { createSetupToken, revokeAllDevices } from "@przepisy/database";
import { useTestDatabase } from "@przepisy/database/testing";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app";
import {
  createNotificationService,
  type NotificationService,
} from "../../src/notifications/notification-service";
import type { SendPush, SendResult } from "../../src/notifications/push-sender";
import { noPhotos } from "../helpers";

const db = useTestDatabase();
const ORIGIN = "https://przepisy.example";
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

let app: FastifyInstance;
let service: NotificationService;
let cookies: Record<string, string>;
let sent: { endpoint: string; tag: string; text: string; url: string }[];
let results: SendResult[];

const send: SendPush = ({ endpoint }, message) => {
  sent.push({ endpoint, ...message });
  return Promise.resolve({ result: results.shift() ?? "sent" });
};

beforeEach(async () => {
  sent = [];
  results = [];
  await db.client.authorizedDevice.deleteMany();
  service = createNotificationService({
    client: db.client,
    send,
    retryAfterMs: [10, 10],
  });
  app = await buildApp({
    env: { NODE_ENV: "production", WEB_ORIGIN: [ORIGIN], MAX_PHOTO_MEGABYTES: 1 },
    database: { client: db.client, ping: () => Promise.resolve() },
    ...noPhotos(db.client),
    notifications: service,
    logger: false,
  });
  const { token } = await createSetupToken(db.client, "iPhone");
  const response = await app.inject({
    method: "POST",
    url: "/device-session",
    headers: { origin: ORIGIN },
    payload: { token },
  });
  cookies = Object.fromEntries(response.cookies.map(({ name, value }) => [name, value]));
  service.run(log);
});
afterEach(async () => {
  await service.stop();
  await app.close();
});

const browser = (endpoint = `https://web.push.apple.com/${randomUUID()}`) => {
  const pair = createECDH("prime256v1");
  return {
    endpoint,
    keys: {
      p256dh: pair.generateKeys("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
  };
};
const recipeId = randomUUID();
const timer = (id: string, endsInMs: number) => ({
  id,
  endsInMs,
  text: `Krok 1, ${id}`,
  recipeId,
});
const plan = (subscription: object, timers: object[]) =>
  app.inject({
    method: "PUT",
    url: "/timer-notifications",
    cookies,
    headers: { origin: ORIGIN },
    payload: { subscription, timers },
  });
const waiting = async () =>
  (await db.client.timerNotification.findMany()).map(({ timerId }) => timerId).sort();

it("sends a message when a timer is up, and not before", async () => {
  const phone = browser();
  const start = Date.now();
  expect((await plan(phone, [timer("a", 400), timer("b", 60_000)])).statusCode).toBe(200);
  await vi.waitFor(() => expect(sent).toHaveLength(1), { timeout: 3_000 });
  expect(Date.now() - start).toBeGreaterThanOrEqual(400);
  expect(sent).toEqual([
    {
      endpoint: phone.endpoint,
      tag: "a",
      text: "Krok 1, a",
      url: `${ORIGIN}/przepisy/${recipeId}`,
    },
  ]);
  expect(await waiting()).toEqual(["b"]);
});

it("a new list replaces the one before, for this browser only", async () => {
  const [phone, tablet] = [browser(), browser()];
  await plan(phone, [timer("a", 60_000), timer("b", 60_000)]);
  await plan(tablet, [timer("c", 60_000)]);
  await plan(phone, [timer("b", 90_000)]);
  expect(await waiting()).toEqual(["b", "c"]);
  await plan(phone, []);
  expect(await waiting()).toEqual(["c"]);
});

it("tries again after a failure, and forgets a browser that is gone", async () => {
  const phone = browser();
  results = ["failed", "sent"];
  await plan(phone, [timer("a", 0)]);
  await vi.waitFor(() => expect(sent).toHaveLength(2), { timeout: 3_000 });
  results = ["gone"];
  await plan(phone, [timer("b", 0), timer("c", 60_000)]);
  await vi.waitFor(async () => expect(await db.client.pushSubscription.count()).toBe(0), {
    timeout: 3_000,
  });
  expect(await waiting()).toEqual([]);
});

it("sends nothing to a device that has lost its access, or long after the end", async () => {
  await service.stop();
  await plan(browser(), [timer("a", 0)]);
  await db.client.timerNotification.updateMany({
    data: { dueAt: new Date(Date.now() - 31 * 60_000) },
  });
  const later = createNotificationService({ client: db.client, send });
  later.run(log);
  await vi.waitFor(async () => expect(await waiting()).toEqual([]), { timeout: 3_000 });
  await plan(browser(), [timer("b", 300)]);
  await revokeAllDevices(db.client);
  await later.stop();
  const last = createNotificationService({ client: db.client, send });
  last.run(log);
  await vi.waitFor(async () => expect(await waiting()).toEqual([]), { timeout: 3_000 });
  await last.stop();
  expect(sent).toEqual([]);
});

it("keeps its key, and accepts only devices with access and real push services", async () => {
  const key = async () =>
    (await app.inject({ url: "/timer-notifications/key", cookies })).json<{
      publicKey: string;
    }>().publicKey;
  const first = await key();
  expect(first).toMatch(/^[\w-]{87}$/);
  const other = createNotificationService({ client: db.client, send });
  expect(await other.publicKey()).toBe(first);
  expect((await app.inject({ url: "/timer-notifications/key" })).statusCode).toBe(401);
  expect((await plan(browser("https://example.com/a"), [])).statusCode).toBe(400);
  expect(await db.client.pushSubscription.count()).toBe(0);
});
