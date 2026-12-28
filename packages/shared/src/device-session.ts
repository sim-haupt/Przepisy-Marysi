import { z } from "zod";
import { defineEndpoint } from "./contract";

/** 32 random bytes in base64url: the form of every setup and session token. */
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
