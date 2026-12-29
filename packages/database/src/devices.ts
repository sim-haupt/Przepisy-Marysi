import { createHash, randomBytes } from "node:crypto";
import { RecordNotFoundError } from "./errors";
import { type DatabaseClient, inTransaction, type Transaction } from "./transaction";

/*
 * Private device authorization. Tokens leave this file only as return values, for the
 * link, the email or the cookie. The database and every other function see their hashes.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export const SETUP_TOKEN_LIFETIME_MS = 60 * MINUTE_MS;

/** Time for the owner to answer a request for access. */
export const ACCESS_REQUEST_LIFETIME_MS = 7 * DAY_MS;

/** Counts only requests without an answer. */
export const MAX_WAITING_REQUESTS_PER_DAY = 20;

/** Counted from the last use, so a device in regular use never has to be set up again. */
export const DEVICE_SESSION_LIFETIME_MS = 365 * DAY_MS;

/** A session is extended at most this often, so that not every request writes. */
export const DEVICE_SESSION_RENEWAL_MS = DAY_MS;

export interface IssuedToken {
  token: string;
  expiresAt: Date;
}

export type DeviceState = "active" | "expired" | "revoked";

export interface DeviceSummary {
  id: string;
  name: string;
  state: DeviceState;
  createdAt: Date;
  /** Exact to DEVICE_SESSION_RENEWAL_MS. */
  lastUsedAt: Date | null;
}

/** Creates the secret for one setup link. It authorizes one device, once. */
export async function createSetupToken(
  db: DatabaseClient,
  deviceName: string,
  now = new Date(),
): Promise<IssuedToken> {
  await db.setupToken.deleteMany({ where: { usedAt: null, expiresAt: { lte: now } } });

  const token = newToken();
  const expiresAt = new Date(now.getTime() + SETUP_TOKEN_LIFETIME_MS);
  await db.setupToken.create({
    data: { tokenHash: hashToken(token), deviceName, createdAt: now, expiresAt },
  });
  return { token, expiresAt };
}

/**
 * Exchanges a setup token for the session of a new device. Returns null when the token is
 * unknown, used or expired.
 */
export function redeemSetupToken(
  db: DatabaseClient,
  setupToken: string,
  now = new Date(),
): Promise<IssuedToken | null> {
  const tokenHash = hashToken(setupToken);
  // Raw SQL needs the time zone spelled out, or the setting of the server decides.
  const nowText = now.toISOString();

  return inTransaction(db, async (tx) => {
    // One statement checks and uses the token. PostgreSQL locks the row, so of several
    // simultaneous attempts only the first still finds the token unused.
    const [used] = await tx.$queryRaw<{ id: string; device_name: string }[]>`
      UPDATE setup_token SET used_at = ${nowText}::timestamptz
      WHERE token_hash = ${tokenHash} AND used_at IS NULL
        AND expires_at > ${nowText}::timestamptz
      RETURNING id, device_name`;
    if (!used) return null;

    const token = newToken();
    const { deviceId, expiresAt } = await startSession(
      tx,
      used.device_name,
      hashToken(token),
      now,
    );
    await tx.setupToken.update({ where: { id: used.id }, data: { deviceId } });
    return { token, expiresAt };
  });
}

/**
 * A device asks for access. Its token goes into its cookie at once and starts to work when the
 * other one, from the email, grants access. Returns null while too many requests wait: strangers
 * must not be able to fill the mailbox of the owner.
 */
export async function createAccessRequest(
  db: DatabaseClient,
  name: string,
  now = new Date(),
): Promise<{ id: string; deviceToken: string; approvalToken: string } | null> {
  await db.accessRequest.deleteMany({ where: { expiresAt: { lte: now } } });
  const waiting = await db.accessRequest.count({
    where: { grantedAt: null, createdAt: { gt: new Date(now.getTime() - DAY_MS) } },
  });
  if (waiting >= MAX_WAITING_REQUESTS_PER_DAY) return null;

  const deviceToken = newToken();
  const approvalToken = newToken();
  const { id } = await db.accessRequest.create({
    data: {
      name,
      deviceTokenHash: hashToken(deviceToken),
      approvalTokenHash: hashToken(approvalToken),
      createdAt: now,
      expiresAt: new Date(now.getTime() + ACCESS_REQUEST_LIFETIME_MS),
    },
  });
  return { id, deviceToken, approvalToken };
}

/** The request of this device that still waits for an answer. */
export function findWaitingRequest(
  db: DatabaseClient,
  deviceToken: string,
  now = new Date(),
): Promise<{ id: string; name: string } | null> {
  return db.accessRequest.findFirst({
    where: {
      deviceTokenHash: hashToken(deviceToken),
      grantedAt: null,
      expiresAt: { gt: now },
    },
    select: { id: true, name: true },
  });
}

/** Takes back a request, unless access was granted in the meantime. */
export async function deleteWaitingRequest(
  db: DatabaseClient,
  id: string,
): Promise<void> {
  await db.accessRequest.deleteMany({ where: { id, grantedAt: null } });
}

/**
 * Gives access to the device that asked. Returns null when the token is unknown or expired.
 * Repeating it changes nothing, so a revoked device does not get in again with an old email.
 */
export function grantAccess(
  db: DatabaseClient,
  approvalToken: string,
  now = new Date(),
): Promise<{ name: string } | null> {
  const approvalTokenHash = hashToken(approvalToken);
  return inTransaction(db, async (tx) => {
    // One statement checks and marks the request, so only one of several attempts goes on.
    const [granted] = await tx.accessRequest.updateManyAndReturn({
      where: { approvalTokenHash, grantedAt: null, expiresAt: { gt: now } },
      data: { grantedAt: now },
    });
    if (granted) {
      await startSession(tx, granted.name, granted.deviceTokenHash, now);
      return { name: granted.name };
    }
    return tx.accessRequest.findFirst({
      where: { approvalTokenHash, grantedAt: { not: null }, expiresAt: { gt: now } },
      select: { name: true },
    });
  });
}

/** Creates a device whose cookie holds the token with this hash. */
async function startSession(
  tx: Transaction,
  name: string,
  tokenHash: string,
  now: Date,
): Promise<{ deviceId: string; expiresAt: Date }> {
  const expiresAt = new Date(now.getTime() + DEVICE_SESSION_LIFETIME_MS);
  const { id: deviceId } = await tx.authorizedDevice.create({
    data: { name, createdAt: now },
  });
  await tx.deviceSession.create({
    data: { deviceId, tokenHash, createdAt: now, lastUsedAt: now, expiresAt },
  });
  return { deviceId, expiresAt };
}

/**
 * Finds the device a session token belongs to. Returns null unless the session is valid.
 * `renewed` tells the caller to send the cookie again with a full lifetime.
 */
export async function authenticateDevice(
  db: DatabaseClient,
  sessionToken: string,
  now = new Date(),
): Promise<{ deviceId: string; renewed: boolean } | null> {
  const session = await db.deviceSession.findUnique({
    where: { tokenHash: hashToken(sessionToken) },
    include: { device: true },
  });
  if (
    !session ||
    session.revokedAt ||
    session.device.revokedAt ||
    session.expiresAt <= now
  ) {
    return null;
  }

  const { id, deviceId } = session;
  const lastUsedAt = session.lastUsedAt ?? session.createdAt;
  if (now.getTime() - lastUsedAt.getTime() < DEVICE_SESSION_RENEWAL_MS) {
    return { deviceId, renewed: false };
  }

  // The token itself stays the same. If it changed and the answer got lost on a weak
  // connection, the device would be locked out.
  const { count } = await db.deviceSession.updateMany({
    where: { id, revokedAt: null },
    data: {
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + DEVICE_SESSION_LIFETIME_MS),
    },
  });
  // Zero when the device was revoked a moment ago.
  return count === 0 ? null : { deviceId, renewed: true };
}

/** All devices that were ever authorized, newest first. */
export async function listDevices(
  db: DatabaseClient,
  now = new Date(),
): Promise<DeviceSummary[]> {
  const devices = await db.authorizedDevice.findMany({
    include: { sessions: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return devices.map(({ id, name, createdAt, revokedAt, sessions }) => {
    const isActive = sessions.some(
      (session) => !session.revokedAt && session.expiresAt > now,
    );
    const lastUses = sessions.flatMap(({ lastUsedAt }) => lastUsedAt?.getTime() ?? []);
    return {
      id,
      name,
      state: revokedAt ? "revoked" : isActive ? "active" : "expired",
      createdAt,
      lastUsedAt: lastUses.length > 0 ? new Date(Math.max(...lastUses)) : null,
    };
  });
}

/** Ends the access of one device. Repeating it changes nothing. */
export function revokeDevice(
  db: DatabaseClient,
  id: string,
  now = new Date(),
): Promise<void> {
  return inTransaction(db, async (tx) => {
    if (!(await tx.authorizedDevice.findUnique({ where: { id } }))) {
      throw new RecordNotFoundError(`Device ${id} does not exist`);
    }
    await tx.authorizedDevice.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.deviceSession.updateMany({
      where: { deviceId: id, revokedAt: null },
      data: { revokedAt: now },
    });
  });
}

/** Ends the access of every device, of unused setup links and of requests without an answer. */
export function revokeAllDevices(
  db: DatabaseClient,
  now = new Date(),
): Promise<{ devices: number; setupLinks: number }> {
  return inTransaction(db, async (tx) => {
    // Links and requests first. This waits for a device that is being authorized right now, and the
    // next statement then sees that device too.
    const links = await tx.setupToken.deleteMany({ where: { usedAt: null } });
    await tx.accessRequest.deleteMany({ where: { grantedAt: null } });
    const devices = await tx.authorizedDevice.updateMany({
      where: { revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.deviceSession.updateMany({
      where: { revokedAt: null },
      data: { revokedAt: now },
    });
    return { devices: devices.count, setupLinks: links.count };
  });
}

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** A plain hash is enough: nobody can guess 256 random bits, unlike a password. */
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
