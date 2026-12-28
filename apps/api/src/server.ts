import { createDatabase } from "@przepisy/database";
import { EnvValidationError } from "@przepisy/shared";
import { buildApp } from "./app";
import {
  cleanUpDishImageJobs,
  createDishImageService,
} from "./dish-images/dish-image-service";
import { createDishPainter } from "./dish-images/dish-painter";
import { type Env, loadEnv } from "./env";
import { loggerOptions } from "./lib/logger";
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
const app = await buildApp({
  env,
  database,
  photos,
  recognition,
  dishImages,
  logger: loggerOptions(env),
});
app.addHook("onClose", async () => {
  await Promise.all([recognition?.stop(), dishImages?.stop()]);
  await database.disconnect();
});

const CLEANUP_INTERVAL_MS = 60 * 60_000;

async function cleanUp() {
  const onError = (err: unknown) => app.log.error({ err }, "photo cleanup failed");
  try {
    // First, because it decides which images are not needed any more.
    await cleanUpDishImageJobs(database.client);
    const deleted = await photos.cleanUp(onError);
    if (deleted.photos + deleted.files > 0) app.log.info(deleted, "photo cleanup");
  } catch (err) {
    onError(err);
  }
}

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
  if (!OPENAI_API_KEY) {
    app.log.warn("OPENAI_API_KEY is not set, so AI cannot read recipes or make images");
  }
} catch (err) {
  app.log.fatal({ err }, "server could not start");
  await app.close();
  process.exit(1);
}
