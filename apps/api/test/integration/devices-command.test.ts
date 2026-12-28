import { authenticateDevice, redeemSetupToken } from "@przepisy/database";
import { useTestDatabase } from "@przepisy/database/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { runDevices } from "../../src/cli/run-devices";

const db = useTestDatabase();

async function run(...args: string[]) {
  let output = "";
  const exitCode = await runDevices(args, {
    db: db.client,
    webOrigin: "https://przepisy.example",
    write: (text) => void (output += text),
  });
  return { exitCode, output };
}

/** Creates a link with the command and opens it. */
async function authorize(name: string) {
  const { output } = await run("link", "--name", name);
  const token = /https:\/\/przepisy\.example\/aktywacja#(\S+)/.exec(output)![1]!;
  const session = await redeemSetupToken(db.client, token);
  return session!.token;
}

beforeEach(async () => {
  await db.client.setupToken.deleteMany();
  await db.client.authorizedDevice.deleteMany();
});

describe("pnpm devices", () => {
  it("creates links that work, and lists the devices", async () => {
    expect((await run("list")).output).toContain("No device");
    await authorize("Tablet Marysi");
    const { exitCode, output } = await run("list");
    expect(exitCode).toBe(0);
    expect(output).toMatch(/^[0-9a-f-]{36} {2}active .*Tablet Marysi\n$/);
  });

  it("revokes one device", async () => {
    const tablet = await authorize("Tablet");
    const phone = await authorize("Telefon");
    const id = /^(\S+) .*Tablet$/m.exec((await run("list")).output)![1]!;

    expect((await run("revoke", id)).exitCode).toBe(0);
    expect(await authenticateDevice(db.client, tablet)).toBeNull();
    expect(await authenticateDevice(db.client, phone)).not.toBeNull();
    expect((await run("list")).output).toMatch(/revoked .*Tablet$/m);
  });

  it("revokes everything", async () => {
    const tablet = await authorize("Tablet");
    await run("link", "--name", "Telefon");
    const { output } = await run("revoke-all");
    expect(output).toContain("Devices: 1. Unused setup links: 1.");
    expect(await authenticateDevice(db.client, tablet)).toBeNull();
  });

  it.each([
    ["no command", []],
    ["an unknown command", ["destroy"]],
    ["a link without a name", ["link"]],
    ["a link with a blank name", ["link", "--name", " "]],
    ["a name without quotes", ["link", "--name", "Tablet", "Marysi"]],
    ["an unknown option", ["list", "--all"]],
    ["revoke without an id", ["revoke"]],
    ["revoke with something else than an id", ["revoke", "Tablet"]],
    ["revoke-all with an id", ["revoke-all", "01940000-0000-7000-8000-000000000000"]],
    ["an id that does not exist", ["revoke", "01940000-0000-7000-8000-000000000000"]],
  ])("fails and changes nothing for %s", async (_name, args) => {
    await authorize("Tablet");
    const before = await db.client.setupToken.count();
    expect((await run(...args)).exitCode).toBe(1);
    expect(await db.client.setupToken.count()).toBe(before);
    expect((await run("list")).output).toContain("active");
  });
});
