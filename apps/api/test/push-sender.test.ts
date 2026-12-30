import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { generateVAPIDKeys } from "web-push";
import { afterEach, expect, it } from "vitest";
import { isPushService, sendPush } from "../src/notifications/push-sender";

let close: (() => void) | undefined;
afterEach(() => close?.());

/** Reads a message as a browser does (RFC 8291). */
function decrypt(body: Buffer, browser: ReturnType<typeof createECDH>, auth: Buffer) {
  const salt = body.subarray(0, 16);
  const sender = body.subarray(21, 21 + body[20]!);
  const text = (value: string) => Buffer.from(value);
  const derive = (key: Buffer, salt: Buffer, info: Buffer, length: number) =>
    Buffer.from(hkdfSync("sha256", key, salt, info, length));
  const info = Buffer.concat([text("WebPush: info\0"), browser.getPublicKey(), sender]);
  const key = derive(browser.computeSecret(sender), auth, info, 32);
  const cipher = createDecipheriv(
    "aes-128-gcm",
    derive(key, salt, text("Content-Encoding: aes128gcm\0"), 16),
    derive(key, salt, text("Content-Encoding: nonce\0"), 12),
  );
  const content = body.subarray(21 + body[20]!);
  cipher.setAuthTag(content.subarray(-16));
  const plain = Buffer.concat([cipher.update(content.subarray(0, -16)), cipher.final()]);
  // The text ends with a mark, 2, that no letter contains.
  return plain.subarray(0, plain.lastIndexOf(2)).toString();
}

async function deliver(status: number) {
  const requests: { headers: IncomingHttpHeaders; body: Buffer }[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      requests.push({ headers: request.headers, body: Buffer.concat(chunks) });
      response.writeHead(status).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  close = () => server.close();
  const browser = createECDH("prime256v1");
  browser.generateKeys();
  const auth = randomBytes(16);
  const answer = await sendPush(
    {
      endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/browser`,
      p256dh: browser.getPublicKey("base64url"),
      auth: auth.toString("base64url"),
    },
    {
      tag: "t",
      text: "Krok 3, Żółty sernik",
      url: "https://przepisy.example/przepisy/1",
    },
    generateVAPIDKeys(),
  );
  return { ...answer, request: requests[0]!, browser, auth };
}

it("sends a message that only the browser can read", async () => {
  const { result, request, browser, auth } = await deliver(201);
  expect(result).toBe("sent");
  expect(request.headers).toMatchObject({
    ttl: "1800",
    urgency: "high",
    "content-encoding": "aes128gcm",
    authorization: expect.stringMatching(/^vapid t=.+, ?k=.+/) as string,
  });
  expect(request.body.toString()).not.toContain("sernik");
  expect(JSON.parse(decrypt(request.body, browser, auth))).toEqual({
    web_push: 8030,
    notification: {
      title: "Czas minął",
      body: "Krok 3, Żółty sernik",
      lang: "pl",
      tag: "t",
      navigate: "https://przepisy.example/przepisy/1",
      silent: false,
    },
  });
});

it.each([
  [410, "gone"],
  [404, "gone"],
  [403, "refused"],
  [429, "failed"],
  [503, "failed"],
])("understands the answer %i", async (status, result) => {
  expect((await deliver(status)).result).toBe(result);
});

it("sends only to the push services of browsers", () => {
  expect(isPushService("https://web.push.apple.com/abc")).toBe(true);
  expect(isPushService("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
  expect(isPushService("https://updates.push.services.mozilla.com/wpush/v2/a")).toBe(
    true,
  );
  for (const endpoint of [
    "http://web.push.apple.com/abc",
    "https://web.push.apple.com:8443/abc",
    "https://push.apple.com.example.com/abc",
    "https://evilpush.apple.com.pl/",
    "https://localhost/abc",
    "http://169.254.169.254/latest",
    "http://localhost:4010/push/a",
  ])
    expect(isPushService(endpoint)).toBe(false);
  expect(isPushService("http://localhost:4010/push/a", "http://localhost:4010")).toBe(
    true,
  );
});
