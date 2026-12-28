import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { TestProject } from "vitest/node";
import { createDatabase } from "../../src";

declare module "vitest" {
  interface ProvidedContext {
    /** A database with all migrations applied. Test files copy it and never change it. */
    templateUrl: string;
  }
}

const packageDir = fileURLToPath(new URL("../..", import.meta.url));
const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));

/**
 * Applies the real migrations to a new, empty database and removes it at the end.
 *
 * TEST_DATABASE_URL only says which server to use. The database it names is never read or
 * changed. There is no fallback to DATABASE_URL, so tests cannot reach another server by
 * accident.
 */
export default async function setup(project: TestProject) {
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const serverUrl = process.env.TEST_DATABASE_URL;
  if (!serverUrl) {
    throw new Error("Set TEST_DATABASE_URL to run integration tests. See .env.example.");
  }

  const name = `przepisy_test_${randomBytes(6).toString("hex")}`;
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const server = createDatabase({ url: serverUrl });
  await server.client.$executeRawUnsafe(`CREATE DATABASE ${name}`);

  try {
    execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
      cwd: packageDir,
      env: { ...process.env, DATABASE_URL: url.href },
      stdio: "pipe",
    });
  } catch (error) {
    await server.client.$executeRawUnsafe(`DROP DATABASE ${name}`);
    await server.disconnect();
    throw error;
  }
  project.provide("templateUrl", url.href);

  return async () => {
    await server.client.$executeRawUnsafe(`DROP DATABASE ${name} WITH (FORCE)`);
    await server.disconnect();
  };
}
