import { parseArgs } from "node:util";
import {
  createSetupToken,
  type DatabaseClient,
  listDevices,
  RecordNotFoundError,
  revokeAllDevices,
  revokeDevice,
} from "@przepisy/database";
import { ACTIVATION_PATH } from "@przepisy/shared";
import { z } from "zod";

const USAGE = `Manages the devices that may open the cookbook.

  pnpm devices link --name "Tablet"   Create a setup link for one device
  pnpm devices list                   List devices
  pnpm devices revoke <id>            End the access of one device
  pnpm devices revoke-all             End the access of all devices and unused links
`;

export interface DevicesCommandContext {
  db: DatabaseClient;
  /** Address of the web app, for the setup link. */
  webOrigin: string;
  write: (text: string) => void;
}

/** Runs one command and returns the exit code of the process. */
export async function runDevices(
  args: string[],
  { db, webOrigin, write }: DevicesCommandContext,
): Promise<number> {
  const fail = (message: string) => {
    write(`${message}\n\n${USAGE}`);
    return 1;
  };

  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: { name: { type: "string" }, help: { type: "boolean", short: "h" } },
    });
  } catch (error) {
    return fail((error as Error).message);
  }
  const { values, positionals } = parsed;
  const [command, id, ...rest] = positionals;
  if (values.help) {
    write(USAGE);
    return 0;
  }
  if (rest.length > 0 || (id !== undefined && command !== "revoke")) {
    return fail("Too many arguments. Put a name with spaces in quotes.");
  }
  if (values.name !== undefined && command !== "link") {
    return fail("Only link takes a --name.");
  }

  switch (command) {
    case "link": {
      const name = values.name?.trim();
      if (!name) return fail('Name the device, for example --name "Tablet".');
      const { token, expiresAt } = await createSetupToken(db, name);
      write(
        `Setup link for "${name}". It works once, until ${formatDate(expiresAt)}.\n` +
          `Open it on the device itself, in the browser that will be used every day.\n\n` +
          `${webOrigin}${ACTIVATION_PATH}#${token}\n\n` +
          `Whoever opens it first gets access. Do not store it.\n`,
      );
      return 0;
    }
    case "list": {
      const devices = await listDevices(db);
      if (devices.length === 0) write("No device has been authorized yet.\n");
      for (const { id, state, createdAt, lastUsedAt, name } of devices) {
        const lastUse = lastUsedAt ? formatDate(lastUsedAt) : "never";
        write(
          `${id}  ${state.padEnd(7)}  authorized ${formatDate(createdAt)}  ` +
            `last used ${lastUse}  ${name}\n`,
        );
      }
      return 0;
    }
    case "revoke": {
      if (!z.uuid().safeParse(id).success) {
        return fail("Give the id of a device, as shown by: pnpm devices list");
      }
      try {
        await revokeDevice(db, id!);
      } catch (error) {
        if (!(error instanceof RecordNotFoundError)) throw error;
        write("There is no device with this id.\n");
        return 1;
      }
      write("The device no longer has access.\n");
      return 0;
    }
    case "revoke-all": {
      const { devices, setupLinks } = await revokeAllDevices(db);
      write(`Access ended. Devices: ${devices}. Unused setup links: ${setupLinks}.\n`);
      return 0;
    }
    default:
      return fail(command ? `Unknown command: ${command}` : "Choose a command.");
  }
}

function formatDate(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}
