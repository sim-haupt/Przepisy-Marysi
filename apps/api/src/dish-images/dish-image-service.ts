import {
  type ClaimedDishImage,
  claimDishImage,
  ClaimLostError,
  cleanUpDishImages,
  completeDishImage,
  continueDishImage,
  createDishImage,
  type Database,
  failDishImage,
  isDishPhotoMissing,
  type Media,
  recipeContent,
  releaseDishImage,
  startDishImageRun,
  stopDishImageRuns,
} from "@przepisy/database";
import type { DishImageErrorCode, DishImageRecipe } from "@przepisy/shared";
import type { FastifyBaseLogger } from "fastify";
import { AppError } from "../lib/app-error";
import { createJobLoop, pause } from "../lib/job-loop";
import type { PhotoService } from "../photos/photo-service";
import type { DishPainter } from "./dish-painter";
import { DishImageError, MAX_ATTEMPTS } from "./errors";
import { DISH_PROMPT_VERSION, dishPrompt } from "./prompt";

export type DishImageTimes = {
  /** How long a job belongs to this process without a renewal. */
  claimMs: number;
  /** How often to renew the claim and to ask whether the user still wants the image. */
  checkMs: number;
  /** How often to look for jobs that nobody has announced, such as those due for a retry. */
  idleMs: number;
  /** The wait before the second attempt. It is three times longer before each further one. */
  retryMs: number;
  /** The wait before a finished image is stored again after the storage has failed. */
  storeAgainMs: number;
};

const TIMES: DishImageTimes = {
  claimMs: 60_000,
  checkMs: 5_000,
  idleMs: 10_000,
  retryMs: 10_000,
  storeAgainMs: 5_000,
};

/** Asking for a second recipe does not have to wait for the first. */
const PARALLEL_JOBS = 2;
/** An image that is paid for is not given up at the first problem of the storage. */
const STORE_ATTEMPTS = 4;

const DAY_MS = 24 * 60 * 60_000;
/** How long an image waits for the decision of the user, for example after a closed page. */
const UNDECIDED_LIFETIME_MS = 7 * DAY_MS;
/** How long jobs stay whose image is gone, to find out why something has failed. */
const ENDED_LIFETIME_MS = 30 * DAY_MS;

/** After these, every further image of a run would fail in the same way. */
const ENDS_RUN = new Set<DishImageErrorCode>([
  "NOT_CONFIGURED",
  "QUOTA_EXHAUSTED",
  "REQUEST_REJECTED",
]);

type Log = Pick<FastifyBaseLogger, "info" | "warn" | "error">;

export type DishImageService = ReturnType<typeof createDishImageService>;

/** Queues images of dishes and makes them in the background. The queue is in the database. */
export function createDishImageService({
  client,
  photos,
  painter,
  times = TIMES,
}: {
  client: Database["client"];
  photos: Pick<PhotoService, "addGenerated">;
  painter: DishPainter;
  times?: DishImageTimes;
}) {
  /** Set by `run`. Nothing is logged before. */
  let log: Log;
  const claimEnd = () => new Date(Date.now() + times.claimMs);

  const loop = createJobLoop({
    claim: () => claimDishImage(client, new Date(), claimEnd()),
    work,
    onClaimError: (err) => log.error({ err }, "image jobs could not be read"),
    parallel: PARALLEL_JOBS,
    idleMs: times.idleMs,
  });

  async function work(job: ClaimedDishImage) {
    const watch = watchClaim(job);
    try {
      try {
        await makeImage(job, AbortSignal.any([loop.signal, watch.signal]));
      } catch (error) {
        if (watch.reason() === "lost") throw error;
        if (watch.reason() === "unwanted") {
          await fail(job, new DishImageError("CANCELLED", "The user has cancelled"));
        } else if (loop.signal.aborted) await releaseDishImage(client, job);
        else await fail(job, error);
      }
    } catch (err) {
      // The database is away, or another process has the job. When the claim ends, whoever is
      // there makes a new attempt.
      log.error({ err, jobId: job.id }, "image generation interrupted");
    } finally {
      watch.stop();
    }
  }

  /** Renews the claim while the work goes on, and stops the work when there is no need for it. */
  function watchClaim(job: ClaimedDishImage) {
    const stopWork = new AbortController();
    const end = new AbortController();
    let reason: "lost" | "unwanted" | null = null;
    const stopBecause = (why: "lost" | "unwanted") => {
      reason = why;
      stopWork.abort();
    };
    if (job.decision === "DISCARDED") stopBecause("unwanted");
    void (async () => {
      while (!reason) {
        await pause(times.checkMs, end.signal);
        if (end.signal.aborted) return;
        try {
          const isWanted = await continueDishImage(client, job, claimEnd());
          if (!isWanted) stopBecause("unwanted");
        } catch (err) {
          if (err instanceof ClaimLostError) stopBecause("lost");
          // The database may be back at the next try, before the claim ends.
          else log.warn({ err, jobId: job.id }, "an image job could not be renewed");
        }
      }
    })();
    return {
      signal: stopWork.signal,
      reason: () => reason,
      stop: () => end.abort(),
    };
  }

  async function makeImage(job: ClaimedDishImage, signal: AbortSignal) {
    signal.throwIfAborted();
    // After failures, the number of attempts is larger without any interruption.
    const limit = job.errorCode
      ? MAX_ATTEMPTS.SERVICE_UNAVAILABLE
      : MAX_ATTEMPTS.INTERRUPTED;
    if (job.attempts > limit) {
      throw new DishImageError("INTERRUPTED", "The job was interrupted too often");
    }
    if (job.runId && !(await isDishPhotoMissing(client, job.recipeId))) {
      throw new DishImageError("CANCELLED", "The recipe needs no image any more");
    }
    const { file, usage } = await painter.paint(job, signal);
    // From here on nothing is aborted: the image exists and only has to be kept.
    const { id } = await store(file);
    await completeDishImage(client, job, id);
    log.info({ jobId: job.id, ...usage }, "dish image finished");
  }

  async function store(file: Buffer): Promise<Media> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await photos.addGenerated(
          file,
          new Date(Date.now() + UNDECIDED_LIFETIME_MS),
        );
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        if (error.code !== "STORAGE_UNAVAILABLE") {
          throw new DishImageError("RESULT_INVALID", error.message);
        }
        if (attempt === STORE_ATTEMPTS) {
          throw new DishImageError("STORAGE_UNAVAILABLE", error.message);
        }
        await pause(times.storeAgainMs, loop.signal);
      }
    }
  }

  async function fail(job: ClaimedDishImage, error: unknown) {
    const errorCode = error instanceof DishImageError ? error.code : "INTERNAL_ERROR";
    const nextAttemptAt =
      job.attempts < MAX_ATTEMPTS[errorCode]
        ? new Date(Date.now() + times.retryMs * 3 ** (job.attempts - 1))
        : null;
    await failDishImage(client, job, { errorCode, nextAttemptAt });
    if (job.runId && ENDS_RUN.has(errorCode)) await stopDishImageRuns(client);
    const details = { jobId: job.id, errorCode, attempt: job.attempts, nextAttemptAt };
    if (errorCode === "CANCELLED") log.info(details, "dish image cancelled");
    else if (error instanceof DishImageError) {
      log.warn({ ...details, reason: error.message }, "dish image failed");
    } else log.error({ ...details, err: error }, "dish image failed");
  }

  const describe = (recipe: DishImageRecipe) => ({
    model: painter.model,
    quality: painter.quality,
    promptVersion: DISH_PROMPT_VERSION,
    prompt: dishPrompt(recipe),
  });

  return {
    /** Queues an image, unless one of the same recipe is on its way. */
    async start({
      id,
      recipeId,
      recipe,
    }: {
      id: string;
      recipeId: string;
      recipe: DishImageRecipe;
    }): Promise<void> {
      await createDishImage(client, { id, recipeId, ...describe(recipe) });
      loop.wake();
    },

    /** Queues an image for every recipe without one, unless such a run is still working. */
    async startRun(id: string): Promise<void> {
      await startDishImageRun(client, id, (recipe) =>
        // A published recipe always has a name.
        describe({ ...recipeContent(recipe), name: recipe.name ?? "" }),
      );
      loop.wake();
    },

    /** Begins to work on jobs, including those that an earlier process has left. */
    run(logger: Log) {
      log = logger;
      loop.run();
    },

    /** Gives running jobs back, so that the next process continues at once. */
    stop: () => loop.stop(),
  };
}

/** Forgets images without a decision, and jobs without an image. Also needed without a key. */
export const cleanUpDishImageJobs = (client: Database["client"], now = new Date()) =>
  cleanUpDishImages(client, {
    undecidedSince: new Date(now.getTime() - UNDECIDED_LIFETIME_MS),
    endedBefore: new Date(now.getTime() - ENDED_LIFETIME_MS),
  });
