import { execFileSync } from "node:child_process";
import { type Browser, test as base } from "@playwright/test";

/** Runs a real command of the API against the database of the test servers. */
export function runCommand(...args: string[]): string {
  return execFileSync("pnpm", ["--filter", "@przepisy/api", "--silent", ...args], {
    encoding: "utf8",
  });
}

const devices = (...args: string[]) => runCommand("devices", ...args);

/** The names start with "E2E", so that leftovers are easy to recognize. */
export function createSetupLink(name: string): string {
  return /https?:\S+/.exec(devices("link", "--name", `E2E ${name}`))![0];
}

export function revoke(name: string) {
  for (const line of devices("list").split("\n")) {
    if (line.endsWith(`  E2E ${name}`) && line.includes("  active ")) {
      devices("revoke", line.split(" ")[0]!);
    }
  }
}

type StorageState = Awaited<
  ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>
>;

/** Sets up a new device. `revoke` it afterwards. */
export async function authorize(browser: Browser, name: string): Promise<StorageState> {
  // Inside a test, a new page would otherwise be authorized already.
  const page = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  await page.goto(createSetupLink(name));
  await page.getByRole("button", { name: "Otwórz książkę" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  const state = await page.context().storageState();
  await page.close();
  return state;
}

/** Like the normal `test`, but in a browser that is authorized already. */
export const test = base.extend<object, { authorizedState: StorageState }>({
  authorizedState: [
    async ({ browser }, use, { project, workerIndex }) => {
      const name = `${project.name} ${workerIndex}`;
      await use(await authorize(browser, name));
      revoke(name);
    },
    { scope: "worker" },
  ],
  storageState: ({ authorizedState }, provide) => provide(authorizedState),
});

export { expect } from "@playwright/test";
