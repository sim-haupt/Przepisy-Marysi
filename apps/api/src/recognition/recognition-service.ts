import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  type ClaimedImport,
  claimImport,
  ClaimLostError,
  completeImport,
  continueImport,
  createImport,
  type Database,
  failImport,
  type Import,
  RecordNotFoundError,
  releaseImport,
  retryImport,
} from "@przepisy/database";
import type { FastifyBaseLogger } from "fastify";
import type { PhotoService } from "../photos/photo-service";
import { MAX_ATTEMPTS, RecognitionError } from "./errors";
import { readExtraction, type Source } from "./extraction";
import { PROMPT_VERSION } from "./prompt";
import { type RecipeReader, RequestEndedError } from "./recipe-reader";

export type RecognitionTimes = {
  /** How long a job belongs to this process without a renewal. Longer than any single step. */
  claimMs: number;
  /** How often to ask OpenAI for the result. */
  pollMs: number;
  /** The longest that one request may take at OpenAI. */
  limitMs: number;
  /** How often to look for jobs that nobody has announced, such as those due for a retry. */
  idleMs: number;
  /** The wait before the second attempt. It is four times longer before each further one. */
  retryMs: number;
};

const TIMES: RecognitionTimes = {
  claimMs: 4 * 60_000,
  pollMs: 4_000,
  limitMs: 15 * 60_000,
  idleMs: 10_000,
  retryMs: 30_000,
};

/** A long job does not hold up a short one behind it. */
const PARALLEL_JOBS = 2;

type Log = Pick<FastifyBaseLogger, "info" | "warn" | "error">;

export type RecognitionSource = { photoIds: string[] } | { text: string };

export type RecognitionService = ReturnType<typeof createRecognitionService>;

/** Queues recognitions and works on them in the background. The queue is in the database. */
export function createRecognitionService({
  client,
  photos,
  reader,
  times = TIMES,
}: {
  client: Database["client"];
  photos: Pick<PhotoService, "get" | "readForRecognition">;
  reader: RecipeReader;
  times?: RecognitionTimes;
}) {
  const stopping = new AbortController();
  const { signal } = stopping;
  let wakeUp = new AbortController();
  let running: Promise<unknown> | null = null;
  /** Set by `run`. Nothing is logged before. */
  let log: Log;

  const inFuture = (ms: number) => new Date(Date.now() + ms);
  const claimEnd = () => inFuture(times.claimMs);

  /** Announces a job that is due now. */
  function lookForJobs() {
    wakeUp.abort();
    wakeUp = new AbortController();
  }

  async function workOnJobs() {
    while (!signal.aborted) {
      let job: ClaimedImport | null = null;
      // Before looking, so that a job added in the meantime is not missed.
      const wake = wakeUp.signal;
      try {
        job = await claimImport(client, new Date(), claimEnd());
      } catch (err) {
        log.error({ err }, "recognition jobs could not be read");
      }
      if (job) await work(job);
      else await pause(times.idleMs, AbortSignal.any([signal, wake]));
    }
  }

  async function work(job: ClaimedImport) {
    try {
      try {
        if (job.attempts > MAX_ATTEMPTS.INTERRUPTED) {
          throw new RecognitionError("INTERRUPTED", "The job was interrupted too often");
        }
        await recognize(job);
      } catch (error) {
        if (error instanceof ClaimLostError) throw error;
        if (error instanceof StoppedError) await releaseImport(client, job);
        else await fail(job, error);
      }
    } catch (err) {
      // The database is away, or another process has the job. When the claim ends, whoever is
      // there continues with the same request to OpenAI.
      log.error({ err, jobId: job.id }, "recognition interrupted");
    }
  }

  async function recognize(job: ClaimedImport) {
    const request = await submit(job);
    const { answer, usage } = await waitForAnswer(job, request);
    const source: Source =
      job.sourceText === null
        ? { photoCount: job.media.length }
        : { text: job.sourceText };
    const { recipes, warnings } = readExtraction(answer, source);
    await completeImport(client, job, {
      warnings,
      drafts: recipes.map(({ content, photoIndexes, doubtPhotoIndexes }) => {
        const idOf = (index: number) => job.media[index]!.assetId;
        return {
          content: {
            ...content,
            uncertainties: content.uncertainties.map((uncertainty, index) => {
              const photo = doubtPhotoIndexes[index] ?? null;
              return { ...uncertainty, photoId: photo === null ? null : idOf(photo) };
            }),
          },
          photoIds: photoIndexes.map(idOf),
        };
      }),
    });
    log.info(
      { jobId: job.id, recipes: recipes.length, ...usage },
      "recognition finished",
    );
    forget(job, request.responseId);
  }

  /** Sends the job to OpenAI, unless an earlier attempt has done that. */
  async function submit(job: ClaimedImport) {
    if (job.responseId && job.submittedAt) {
      return { responseId: job.responseId, submittedAt: job.submittedAt };
    }
    const input =
      job.sourceText === null
        ? { photos: await loadPhotos(job) }
        : { text: job.sourceText };
    if (signal.aborted) throw new StoppedError();

    const submissionKey = job.submissionKey ?? crypto.randomUUID();
    const submittedAt = new Date();
    await continueImport(client, job, claimEnd(), {
      submissionKey,
      submittedAt,
      model: reader.model,
      promptVersion: PROMPT_VERSION,
    });
    const responseId = await reader.submit(input, submissionKey);
    await continueImport(client, job, claimEnd(), { responseId });
    return { responseId, submittedAt };
  }

  async function loadPhotos(job: Import) {
    try {
      return await Promise.all(
        job.media.map(({ assetId }) => photos.readForRecognition(assetId)),
      );
    } catch (error) {
      throw new RecognitionError("PHOTO_UNAVAILABLE", String(error));
    }
  }

  async function waitForAnswer(
    job: ClaimedImport,
    { responseId, submittedAt }: { responseId: string; submittedAt: Date },
  ) {
    for (;;) {
      let outage: RecognitionError | null = null;
      try {
        const result = await reader.fetch(responseId);
        if (result) return result;
      } catch (error) {
        // Asking again is free, and the result may be there already.
        const isTemporary =
          error instanceof RecognitionError &&
          error.code === "SERVICE_UNAVAILABLE" &&
          !(error instanceof RequestEndedError);
        if (!isTemporary) throw error;
        outage = error;
        log.warn({ jobId: job.id, reason: error.message }, "OpenAI did not answer");
      }
      if (Date.now() - submittedAt.getTime() > times.limitMs) {
        // It may have finished long ago, so the next attempt asks for the same result.
        if (outage) throw outage;
        await reader.cancel(responseId).catch((err: unknown) => {
          log.warn({ err, jobId: job.id }, "a slow request could not be cancelled");
        });
        throw new RecognitionError("TIMED_OUT", "OpenAI took too long");
      }
      await continueImport(client, job, claimEnd());
      await pause(times.pollMs, signal);
      if (signal.aborted) throw new StoppedError();
    }
  }

  async function fail(job: ClaimedImport, error: unknown) {
    const errorCode = error instanceof RecognitionError ? error.code : "INTERNAL_ERROR";
    const willRetry = job.attempts < MAX_ATTEMPTS[errorCode];
    const nextAttemptAt = willRetry
      ? inFuture(times.retryMs * 4 ** (job.attempts - 1))
      : null;
    // After these, a request may still be on its way or finished at OpenAI.
    const keepRequest =
      !(error instanceof RequestEndedError) &&
      ["SERVICE_UNAVAILABLE", "INTERNAL_ERROR", "PHOTO_UNAVAILABLE"].includes(errorCode);
    await failImport(client, job, { errorCode, nextAttemptAt, keepRequest });
    const details = { jobId: job.id, errorCode, attempt: job.attempts, nextAttemptAt };
    if (error instanceof RecognitionError) {
      log.warn({ ...details, reason: error.message }, "recognition failed");
    } else {
      log.error({ ...details, err: error }, "recognition failed");
    }
  }

  /** The result is saved, so OpenAI needs no copy of the photographs any more. */
  function forget(job: Import, responseId: string) {
    reader.forget(responseId).catch((err: unknown) => {
      log.warn(
        { err, jobId: job.id },
        "a finished request could not be deleted at OpenAI",
      );
    });
  }

  return {
    /** Queues a job, or returns the one that has already read the same. */
    async start(id: string, source: RecognitionSource): Promise<Import> {
      const photoIds = "photoIds" in source ? source.photoIds : [];
      const job = await createImport(client, {
        id,
        photoIds,
        sourceText: "text" in source ? source.text : null,
        fingerprint: createHash("sha256")
          .update(
            JSON.stringify({
              model: reader.model,
              prompt: PROMPT_VERSION,
              read: "text" in source ? source.text : await readableCopies(photoIds),
            }),
          )
          .digest("hex"),
      });
      lookForJobs();
      return job;
    },

    /** Reads the same again after a failure, or at once instead of later. */
    async retry(id: string): Promise<Import> {
      const job = await retryImport(client, id);
      lookForJobs();
      return job;
    },

    /** Begins to work on jobs, including those that an earlier process has left. */
    run(logger: Log) {
      log = logger;
      running ??= Promise.all(Array.from({ length: PARALLEL_JOBS }, workOnJobs));
    },

    /** Gives running jobs back. The next process continues without paying again. */
    async stop() {
      stopping.abort();
      await running;
    },
  };

  /** A turned photograph has a new copy, so it is read again. */
  function readableCopies(photoIds: string[]): Promise<string[]> {
    return Promise.all(
      photoIds.map(async (id) => {
        const { variants } = await photos.get(id);
        const copy = variants.find(({ kind }) => kind === "RECOGNITION");
        if (!copy)
          throw new RecordNotFoundError(`Image ${id} does not show an original recipe`);
        return copy.id;
      }),
    );
  }
}

/** The API is stopping. Not a failure of the job. */
class StoppedError extends Error {
  override name = "StoppedError";
}

async function pause(ms: number, signal: AbortSignal) {
  await sleep(ms, undefined, { signal }).catch(() => undefined);
}
