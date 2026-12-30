import {
  type Database,
  deletePushSubscription,
  type DueNotification,
  getPushKeys,
  nextTimerNotificationAt,
  planTimerNotifications,
  type PushKeys,
  takeDueTimerNotification,
} from "@przepisy/database";
import type { PushSubscriptionData } from "@przepisy/shared";
import type { FastifyBaseLogger } from "fastify";
import { generateVAPIDKeys } from "web-push";
import { AppError } from "../lib/app-error";
import { createJobLoop, pause } from "../lib/job-loop";
import { isPushService, sendPush, type SendPush, USEFUL_FOR_MS } from "./push-sender";

export type NotificationService = ReturnType<typeof createNotificationService>;

/** Another copy of the API can have planned something. Railway runs two during a deployment. */
const LOOK_AGAIN_MS = 30_000;
const PARALLEL = 4;
const RETRY_AFTER_MS = [1_000, 5_000, 20_000];

type Log = Pick<FastifyBaseLogger, "info" | "warn" | "error">;

export interface TimerToAnnounce {
  id: string;
  endsInMs: number;
  text: string;
  url: string;
}

/** Tells devices that a timer is up, also when the cookbook is closed there. */
export function createNotificationService({
  client,
  testOrigin,
  send = sendPush,
  retryAfterMs = RETRY_AFTER_MS,
}: {
  client: Database["client"];
  /** The address of a stand-in for the push services. */
  testOrigin?: string | undefined;
  send?: SendPush;
  retryAfterMs?: number[];
}) {
  let log: Log | undefined;
  let keys: Promise<PushKeys> | undefined;
  let lookAgainMs = LOOK_AGAIN_MS;

  function getKeys(): Promise<PushKeys> {
    keys ??= getPushKeys(client, generateVAPIDKeys).catch((error: unknown) => {
      keys = undefined;
      throw error;
    });
    return keys;
  }

  const loop = createJobLoop<DueNotification>({
    claim: async () => {
      const due = await takeDueTimerNotification(client);
      if (due) return due;
      const next = await nextTimerNotificationAt(client);
      const wait = next ? next.getTime() - Date.now() : LOOK_AGAIN_MS;
      lookAgainMs = Math.min(Math.max(wait, 50), LOOK_AGAIN_MS);
      return null;
    },
    work: announce,
    onClaimError: (err) => {
      lookAgainMs = LOOK_AGAIN_MS;
      log?.error({ err }, "looking for finished timers failed");
    },
    parallel: PARALLEL,
    idleMs: () => lookAgainMs,
  });

  async function announce({ timerId, dueAt, text, url, target }: DueNotification) {
    // The API was down for a while, or the device has lost its access.
    if (!target || Date.now() - dueAt.getTime() > USEFUL_FOR_MS) return;
    try {
      for (const wait of [...retryAfterMs, null]) {
        const { result, reason } = await send(
          target,
          { tag: timerId, text, url },
          await getKeys(),
        );
        if (result === "sent") return log?.info("timer notification sent");
        if (result === "gone")
          return await deletePushSubscription(client, target.endpoint);
        // Never the endpoint: whoever knows it can reach the device.
        const service = new URL(target.endpoint).hostname;
        log?.warn({ service, reason }, "timer notification not accepted");
        if (result === "refused" || wait === null || loop.signal.aborted) return;
        await pause(wait, loop.signal);
      }
    } catch (err) {
      log?.error({ err }, "sending a timer notification failed");
    }
  }

  return {
    publicKey: async () => (await getKeys()).publicKey,

    /** Replaces what is planned for this browser. */
    async plan(
      deviceId: string,
      { endpoint, keys }: PushSubscriptionData,
      timers: TimerToAnnounce[],
    ) {
      if (!isPushService(endpoint, testOrigin)) {
        throw new AppError("BAD_REQUEST", "The address is not one of a push service");
      }
      const now = Date.now();
      await planTimerNotifications(
        client,
        deviceId,
        { endpoint, ...keys },
        timers.map(({ id, endsInMs, text, url }) => ({
          timerId: id,
          dueAt: new Date(now + endsInMs),
          text,
          url,
        })),
        new Date(now),
      );
      loop.wake();
    },

    run(logger: Log) {
      log = logger;
      loop.run();
    },
    stop: () => loop.stop(),
  };
}
