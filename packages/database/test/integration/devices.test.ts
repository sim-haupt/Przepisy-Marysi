import { beforeEach, describe, expect, it } from "vitest";
import {
  authenticateDevice,
  createSetupToken,
  DEVICE_SESSION_LIFETIME_MS,
  DEVICE_SESSION_RENEWAL_MS,
  listDevices,
  RecordNotFoundError,
  redeemSetupToken,
  revokeAllDevices,
  revokeDevice,
  SETUP_TOKEN_LIFETIME_MS,
} from "../../src";
import { sha256, useTestDatabase } from "./fixtures";

const db = useTestDatabase();
const start = new Date("2027-01-10T12:00:00.000Z");
const after = (ms: number) => new Date(start.getTime() + ms);

beforeEach(async () => {
  await db.client.setupToken.deleteMany();
  await db.client.authorizedDevice.deleteMany();
});

async function authorize(name = "Tablet") {
  const link = await createSetupToken(db.client, name, start);
  const session = await redeemSetupToken(db.client, link.token, start);
  const [device] = await listDevices(db.client, start);
  return { linkToken: link.token, token: session!.token, id: device!.id };
}

describe("setup tokens", () => {
  it("are long, random and stored only as a hash", async () => {
    const first = await createSetupToken(db.client, "Tablet", start);
    const second = await createSetupToken(db.client, "Telefon", start);
    expect(Buffer.from(first.token, "base64url")).toHaveLength(32);
    expect(second.token).not.toBe(first.token);

    const rows = await db.client.setupToken.findMany();
    expect(rows.map((row) => row.tokenHash)).toContain(sha256(first.token));
    expect(JSON.stringify(rows)).not.toContain(first.token);
  });

  it("authorize one device, with the name given to the link", async () => {
    const { token } = await authorize("Tablet Marysi");
    expect(await listDevices(db.client, start)).toMatchObject([
      { name: "Tablet Marysi", state: "active", createdAt: start, lastUsedAt: start },
    ]);
    const sessions = await db.client.deviceSession.findMany();
    expect(sessions.map((row) => row.tokenHash)).toEqual([sha256(token)]);
  });

  it("work once, also when several requests arrive together", async () => {
    const { token } = await createSetupToken(db.client, "Tablet", start);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => redeemSetupToken(db.client, token, start)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await redeemSetupToken(db.client, token, start)).toBeNull();
    expect(await listDevices(db.client, start)).toHaveLength(1);
  });

  it("expire", async () => {
    const { token, expiresAt } = await createSetupToken(db.client, "Tablet", start);
    expect(expiresAt).toEqual(after(SETUP_TOKEN_LIFETIME_MS));
    expect(await redeemSetupToken(db.client, token, expiresAt)).toBeNull();
    expect(await listDevices(db.client, start)).toEqual([]);
    const justInTime = after(SETUP_TOKEN_LIFETIME_MS - 1);
    expect(await redeemSetupToken(db.client, token, justInTime)).not.toBeNull();
  });

  it("are removed once expired, when the next link is created", async () => {
    await createSetupToken(db.client, "Stary", start);
    await createSetupToken(db.client, "Nowy", after(SETUP_TOKEN_LIFETIME_MS));
    const names = (await db.client.setupToken.findMany()).map((row) => row.deviceName);
    expect(names).toEqual(["Nowy"]);
  });

  it("stay unused when the device cannot be created", async () => {
    const { token } = await createSetupToken(db.client, "Tablet", start);
    await expect(
      db.client.$transaction(async (tx) => {
        await redeemSetupToken(tx, token, start);
        throw new Error("connection lost");
      }),
    ).rejects.toThrow("connection lost");
    expect(await redeemSetupToken(db.client, token, start)).not.toBeNull();
  });
});

describe("sessions", () => {
  it("identify the device and reject every other token", async () => {
    const { token, linkToken, id } = await authorize();
    expect(await authenticateDevice(db.client, token, start)).toEqual({
      deviceId: id,
      renewed: false,
    });
    expect(await authenticateDevice(db.client, linkToken, start)).toBeNull();
    expect(await authenticateDevice(db.client, sha256(token), start)).toBeNull();
  });

  it("are extended by use, at most once a day", async () => {
    const { token } = await authorize();
    const early = after(DEVICE_SESSION_RENEWAL_MS - 1);
    expect((await authenticateDevice(db.client, token, early))?.renewed).toBe(false);

    const nextDay = after(DEVICE_SESSION_RENEWAL_MS);
    expect((await authenticateDevice(db.client, token, nextDay))?.renewed).toBe(true);
    expect((await authenticateDevice(db.client, token, nextDay))?.renewed).toBe(false);
    expect((await listDevices(db.client, nextDay))[0]?.lastUsedAt).toEqual(nextDay);

    // Past the first expiry date, within the extended one.
    const nextYear = after(DEVICE_SESSION_LIFETIME_MS + 1);
    expect(await authenticateDevice(db.client, token, nextYear)).not.toBeNull();
  });

  it("expire when the device is not used", async () => {
    const { token } = await authorize();
    const end = after(DEVICE_SESSION_LIFETIME_MS);
    expect(await authenticateDevice(db.client, token, end)).toBeNull();
    expect((await listDevices(db.client, end))[0]?.state).toBe("expired");
  });
});

describe("revoking", () => {
  it("ends the access of one device and leaves the others alone", async () => {
    const tablet = await authorize("Tablet");
    const phone = await authorize("Telefon");
    await revokeDevice(db.client, tablet.id, start);
    await revokeDevice(db.client, tablet.id, after(1000));

    expect(await authenticateDevice(db.client, tablet.token, start)).toBeNull();
    expect(await authenticateDevice(db.client, phone.token, start)).not.toBeNull();
    const states = (await listDevices(db.client, start)).map(({ name, state }) => [
      name,
      state,
    ]);
    expect(Object.fromEntries(states)).toEqual({ Tablet: "revoked", Telefon: "active" });
    const row = await db.client.authorizedDevice.findUnique({ where: { id: tablet.id } });
    expect(row?.revokedAt).toEqual(start);
  });

  it("does not let a revoked device renew its session", async () => {
    const { token, id } = await authorize();
    await revokeDevice(db.client, id, start);
    const nextDay = after(DEVICE_SESSION_RENEWAL_MS);
    expect(await authenticateDevice(db.client, token, nextDay)).toBeNull();
  });

  it("reports an unknown device", async () => {
    await expect(
      revokeDevice(db.client, "01940000-0000-7000-8000-000000000000"),
    ).rejects.toThrow(RecordNotFoundError);
  });

  it("can end all access, including unused links", async () => {
    const tablet = await authorize("Tablet");
    const phone = await authorize("Telefon");
    const link = await createSetupToken(db.client, "Laptop", start);

    expect(await revokeAllDevices(db.client, start)).toEqual({
      devices: 2,
      setupLinks: 1,
    });
    for (const { token } of [tablet, phone]) {
      expect(await authenticateDevice(db.client, token, start)).toBeNull();
    }
    expect(await redeemSetupToken(db.client, link.token, start)).toBeNull();
  });
});
