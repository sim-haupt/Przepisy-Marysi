import { createDatabase } from "@przepisy/database";
import { EnvValidationError } from "@przepisy/shared";
import { loadEnv } from "../env";
import { runFixtures } from "./run-fixtures";

/* Invented recipes for looking at the app during development. Never part of a build. */
try {
  const env = loadEnv();
  const database = createDatabase({ url: env.DATABASE_URL });
  try {
    process.exitCode = await runFixtures(process.argv.slice(2), {
      db: database.client,
      env,
      write: (text) => void process.stdout.write(text),
    });
  } finally {
    await database.disconnect();
  }
} catch (error) {
  const reason =
    error instanceof EnvValidationError
      ? error.message
      : `The command failed. Is the database reachable? ${(error as Error).message}`;
  process.stderr.write(`${reason}\n`);
  process.exitCode = 1;
}
