import type { PushKeys, PushTarget } from "@przepisy/database";
import { generateRequestDetails } from "web-push";

/** The services that Apple, Google, Mozilla and Microsoft run for their browsers. */
const PUSH_HOSTS =
  /(?:^|\.)(?:push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

/**
 * The address comes from the device, and the API must not be made to call any other one. Tests have
 * a stand-in with an origin of its own.
 */
export function isPushService(endpoint: string, testOrigin?: string): boolean {
  const { protocol, hostname, port, origin } = new URL(endpoint);
  if (testOrigin && origin === testOrigin) return true;
  return protocol === "https:" && port === "" && PUSH_HOSTS.test(hostname);
}

export interface TimerMessage {
  /** Another message about the same timer takes the place of this one. */
  tag: string;
  text: string;
  /** The page that opens when the notification is pressed. */
  url: string;
}

/** "gone" means that this browser does not want any more messages. "failed" is worth another try. */
export type SendResult = "sent" | "gone" | "refused" | "failed";

export type SendPush = (
  target: PushTarget,
  message: TimerMessage,
  keys: PushKeys,
) => Promise<{ result: SendResult; reason?: string }>;

/** Nobody needs to know an hour later. The phone may be offline for a moment. */
export const USEFUL_FOR_MS = 30 * 60_000;
const TIMEOUT_MS = 10_000;

/**
 * Push services want to know whom to ask about strange messages, and Apple refuses messages without
 * it. This says nothing about the owner.
 */
const CONTACT = "mailto:cookbook@example.com";

/**
 * "web_push: 8030" lets iPhones and iPads since version 18.4 show the message themselves. All other
 * browsers hand the same text to public/service-worker.js.
 */
export const payload = ({ tag, text, url }: TimerMessage) =>
  JSON.stringify({
    web_push: 8030,
    notification: {
      title: "Czas minął",
      body: text,
      lang: "pl",
      tag,
      navigate: url,
      silent: false,
    },
  });

/** Encrypts the message for this browser, so that the push service cannot read it. */
export const sendPush: SendPush = async ({ endpoint, p256dh, auth }, message, keys) => {
  let response: Response;
  try {
    const { headers, body } = generateRequestDetails(
      { endpoint, keys: { p256dh, auth } },
      payload(message),
      {
        vapidDetails: { subject: CONTACT, ...keys },
        TTL: USEFUL_FOR_MS / 1000,
        urgency: "high",
      },
    );
    response = await fetch(endpoint, {
      method: "POST",
      headers: Object.entries(headers)
        // `fetch` counts the bytes itself.
        .filter(([name]) => name !== "Content-Length")
        .map(([name, value]): [string, string] => [name, String(value)]),
      body: new Uint8Array(body),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    return { result: "failed", reason: String(error) };
  }
  const reason = `${response.status} ${(await response.text().catch(() => "")).slice(0, 200)}`;
  if (response.ok) return { result: "sent" };
  if (response.status === 404 || response.status === 410) return { result: "gone" };
  const isTemporary = response.status === 429 || response.status >= 500;
  return { result: isTemporary ? "failed" : "refused", reason };
};
