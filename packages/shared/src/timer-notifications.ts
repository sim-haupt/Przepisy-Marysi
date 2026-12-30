import { z } from "zod";
import { defineEndpoint } from "./contract";

/** What the browser needs to let this API send it messages. Public by design. */
export const pushKeyEndpoint = defineEndpoint({
  method: "GET",
  path: "/timer-notifications/key",
  response: z.object({ publicKey: z.string() }),
});

/** Where and how to reach one browser, as `PushSubscription.toJSON()` describes it. */
export const pushSubscriptionSchema = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({
    /** A point on the curve P-256: 65 bytes in base64url. */
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}(==)?$/),
  }),
});

export type PushSubscriptionData = z.infer<typeof pushSubscriptionSchema>;

const WEEK_MS = 7 * 24 * 60 * 60_000;

/**
 * All running timers of one browser. They replace those of the request before, so repeating it does
 * no harm, and a timer that is missing has been cancelled or paused.
 */
export const timerNotificationsEndpoint = defineEndpoint({
  method: "PUT",
  path: "/timer-notifications",
  body: z.object({
    subscription: pushSubscriptionSchema,
    timers: z
      .array(
        z.object({
          id: z.string().min(1).max(200),
          /** Not a time of day, because the clock of the device can be wrong. */
          endsInMs: z.number().int().min(0).max(WEEK_MS),
          text: z.string().min(1).max(400),
          recipeId: z.uuid(),
        }),
      )
      .max(50),
  }),
  response: z.object({}),
});
