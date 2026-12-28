import { createDatabase } from "@przepisy/database";
import { EnvValidationError } from "@przepisy/shared";
import { buildApp } from "./app";
import { type Env, loadEnv } from "./env";
import { loggerOptions } from "./lib/logger";

function loadEnvOrExit(): Env {
  try {
    return loadEnv();
  } catch (error) {
    if (!(error instanceof EnvValidationError)) throw error;
    // The logger needs valid settings, so this one message is written directly.
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

const env = loadEnvOrExit();
const database = createDatabase({
  url: env.DATABASE_URL,
  onConnectionError: (err) => app.log.error({ err }, "idle database connection failed"),
});
const app = await buildApp({ env, database, logger: loggerOptions(env) });
app.addHook("onClose", () => database.disconnect());

// Railway sends SIGTERM on each deployment. Finish open requests before exiting.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, "shutting down");
    app.close().then(
      () => process.exit(0),
      (err: unknown) => {
        app.log.error({ err }, "shutdown failed");
        process.exit(1);
      },
    );
  });
}

try {
  await app.listen({ host: env.HOST, port: env.PORT });
} catch (err) {
  app.log.fatal({ err }, "server could not start");
  await app.close();
  process.exit(1);
}
