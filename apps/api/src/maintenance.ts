import { type Database, purgeTrash } from "@przepisy/database";
import { TRASH_DAYS } from "@przepisy/shared";
import type { FastifyBaseLogger } from "fastify";
import { cleanUpDishImageJobs } from "./dish-images/dish-image-service";
import type { PhotoService } from "./photos/photo-service";

const DAY_MS = 24 * 60 * 60_000;

/**
 * What the API does by itself when it starts and every hour. Each part looks in the database for
 * what is due, so a run that was missed or that failed is made up for by the next one, and a run
 * that happens twice does no harm.
 */
export async function maintain({
  client,
  photos,
  log,
  now = new Date(),
}: {
  client: Database["client"];
  photos: PhotoService;
  log: Pick<FastifyBaseLogger, "info" | "error">;
  now?: Date;
}): Promise<void> {
  try {
    const recipes = await purgeTrash(
      client,
      new Date(now.getTime() - TRASH_DAYS * DAY_MS),
    );
    if (recipes > 0) log.info({ recipes }, "recipes deleted from the trash for good");
  } catch (err) {
    log.error({ err }, "emptying the trash failed");
  }
  const onError = (err: unknown) => log.error({ err }, "photo cleanup failed");
  try {
    // First, because it decides which images are not needed any more.
    await cleanUpDishImageJobs(client);
    const deleted = await photos.cleanUp(onError, now);
    if (deleted.photos + deleted.files > 0) log.info(deleted, "photo cleanup");
  } catch (err) {
    onError(err);
  }
}
