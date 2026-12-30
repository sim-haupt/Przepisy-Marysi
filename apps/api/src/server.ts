import { createDatabase } from "@przepisy/database";
import { EnvValidationError } from "@przepisy/shared";
import { buildApp } from "./app";
import { createRestorationService } from "./backup/restoration-service";
import { createDishImageService } from "./dish-images/dish-image-service";
import { createDishPainter } from "./dish-images/dish-painter";
import { type Env, loadEnv } from "./env";
import { type AccessEmail, createAccessEmail } from "./lib/access-email";
import { loggerOptions } from "./lib/logger";
import { maintain } from "./maintenance";
import { createNotificationService } from "./notifications/notification-service";
import { createPhotoService } from "./photos/photo-service";
import { createRecipeReader } from "./recognition/recipe-reader";
import { createRecognitionService } from "./recognition/recognition-service";
import { createMissingBucket, createStorage } from "./storage";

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
const photos = createPhotoService({
  client: database.client,
  storage: createStorage(env),
  maxPixels: env.MAX_PHOTO_MEGAPIXELS * 1_000_000,
});
const { OPENAI_API_KEY } = env;
const recognition = OPENAI_API_KEY
  ? createRecognitionService({
      client: database.client,
      photos,
      reader: createRecipeReader(
        { ...env, OPENAI_API_KEY },
        { baseURL: env.OPENAI_BASE_URL },
      ),
    })
  : undefined;
const dishImages = OPENAI_API_KEY
  ? createDishImageService({
      client: database.client,
      photos,
      painter: createDishPainter(
        { ...env, OPENAI_API_KEY },
        { baseURL: env.OPENAI_BASE_URL },
      ),
    })
  : undefined;
const restoration = createRestorationService({
  client: database.client,
  photos,
  maxBytes: env.MAX_BACKUP_GIGABYTES * 1024 ** 3,
  maxPhotoBytes: env.MAX_PHOTO_MEGABYTES * 1024 ** 2,
  onError: (err) => app.log.error({ err }, "restoring a backup failed"),
});
const notifications = createNotificationService({
  client: database.client,
  testOrigin: env.PUSH_TEST_ORIGIN,
});
const sendAccessEmail =
  createAccessEmail(env) ??
  // On the computer of a developer, the link in the log replaces the email.
  (env.NODE_ENV === "development"
    ? (email: AccessEmail) => {
        app.log.info(email, "no email is sent in development");
        return Promise.resolve();
      }
    : undefined);
const app = await buildApp({
  env,
  database,
  photos,
  restoration,
  recognition,
  dishImages,
  sendAccessEmail,
  notifications,
  logger: loggerOptions(env),
});
app.addHook("onClose", async () => {
  await Promise.all([
    recognition?.stop(),
    dishImages?.stop(),
    restoration.stop(),
    notifications.stop(),
  ]);
  await database.disconnect();
});

const CLEANUP_INTERVAL_MS = 60 * 60_000;
const cleanUp = () => maintain({ client: database.client, photos, log: app.log });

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
  if (env.NODE_ENV === "development") {
    await createMissingBucket(env).catch((err: unknown) =>
      app.log.error({ err }, "the bucket for photographs could not be created"),
    );
  }
  setInterval(() => void cleanUp(), CLEANUP_INTERVAL_MS).unref();
  void cleanUp();
  recognition?.run(app.log);
  dishImages?.run(app.log);
  notifications.run(app.log);
  if (!sendAccessEmail) {
    app.log.warn(
      "ADMIN_EMAIL or RESEND_API_KEY is not set, so nobody can ask for access",
    );
  }
  if (!OPENAI_API_KEY) {
    app.log.warn("OPENAI_API_KEY is not set, so AI cannot read recipes or make images");
  }
} catch (err) {
  app.log.fatal({ err }, "server could not start");
  await app.close();
  process.exit(1);
}
