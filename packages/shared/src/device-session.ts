import { z } from "zod";
import { defineEndpoint } from "./contract";

/** 32 random bytes in base64url: the form of every token here. */
export const deviceTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/**
 * The page a setup link opens. The token follows after "#", because browsers never send
 * that part of an address to a server or to another site.
 */
export const ACTIVATION_PATH = "/aktywacja";

export const deviceSessionResponseSchema = z.object({
  status: z.literal("authorized"),
});

/** Answers 200 on an authorized device, 401 DEVICE_NOT_AUTHORIZED on any other. */
export const deviceSessionEndpoint = defineEndpoint({
  method: "GET",
  path: "/device-session",
  response: deviceSessionResponseSchema,
});

/**
 * Redeems a setup token and starts the session of a new device, as a cookie. The answer is
 * SETUP_LINK_INVALID for a token that is unknown, used or expired, without saying which.
 */
export const activateDeviceEndpoint = defineEndpoint({
  method: "POST",
  path: "/device-session",
  body: z.object({ token: deviceTokenSchema }),
  response: deviceSessionResponseSchema,
});

/** The page that the link in the email to the owner opens. The token follows after "#", too. */
export const GRANT_PATH = "/dostep";

/** Without line breaks, because the name goes into an email. */
export const accessNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^\P{Cc}+$/u);

const waitingSchema = z.object({ status: z.literal("waiting"), name: z.string() });

/** Asks the owner for access by email. The device gets its cookie now and access later. */
export const requestAccessEndpoint = defineEndpoint({
  method: "POST",
  path: "/access-request",
  body: z.object({ name: accessNameSchema }),
  response: waitingSchema,
});

/** What has become of the request of this device. */
export const accessRequestEndpoint = defineEndpoint({
  method: "GET",
  path: "/access-request",
  response: z.discriminatedUnion("status", [
    z.object({ status: z.literal("none") }),
    waitingSchema,
    z.object({ status: z.literal("granted") }),
  ]),
});

/** Used by the owner, whose own device needs no access: the token from the email is enough. */
export const grantAccessEndpoint = defineEndpoint({
  method: "POST",
  path: "/access-request/grant",
  body: z.object({ token: deviceTokenSchema }),
  response: z.object({ name: z.string() }),
});
