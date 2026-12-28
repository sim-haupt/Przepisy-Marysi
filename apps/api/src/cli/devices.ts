import { createDatabase } from "@przepisy/database";
import { EnvValidationError } from "@przepisy/shared";
import { loadEnv } from "../env";
import { runDevices } from "./run-devices";

/*
 * Administrative command. A setup link goes to standard output and nowhere else, so do not
 * run this where output is collected as a log, such as a deployment command.
 */
try {
  const env = loadEnv();
  const database = createDatabase({ url: env.DATABASE_URL });
  try {
    process.exitCode = await runDevices(process.argv.slice(2), {
      db: database.client,
      webOrigin: env.WEB_ORIGIN[0]!,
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
