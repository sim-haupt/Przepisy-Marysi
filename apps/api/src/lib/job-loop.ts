import { setTimeout as sleep } from "node:timers/promises";

/**
 * Works on the jobs of one queue in the background. The queue itself is in the database, so
 * this only decides when to look at it.
 */
export function createJobLoop<Job>({
  claim,
  work,
  onClaimError,
  parallel,
  idleMs,
}: {
  claim: () => Promise<Job | null>;
  /** Must not reject. */
  work: (job: Job) => Promise<void>;
  onClaimError: (error: unknown) => void;
  parallel: number;
  /** How often to look for jobs that nobody has announced, such as those due for a retry. */
  idleMs: number | (() => number);
}) {
  const stopping = new AbortController();
  const { signal } = stopping;
  let wakeUp = new AbortController();
  let running: Promise<unknown> | null = null;

  async function workOnJobs() {
    while (!signal.aborted) {
      let job: Job | null = null;
      // Before looking, so that a job added in the meantime is not missed.
      const wake = wakeUp.signal;
      try {
        job = await claim();
      } catch (error) {
        onClaimError(error);
      }
      if (job) await work(job);
      else
        await pause(
          typeof idleMs === "number" ? idleMs : idleMs(),
          AbortSignal.any([signal, wake]),
        );
    }
  }

  return {
    /** Aborted when the API stops. */
    signal,
    /** Announces a job that is due now. */
    wake() {
      wakeUp.abort();
      wakeUp = new AbortController();
    },
    run() {
      running ??= Promise.all(Array.from({ length: parallel }, workOnJobs));
    },
    async stop() {
      stopping.abort();
      await running;
    },
  };
}

/** Waits, but not longer than until the signal. */
export async function pause(ms: number, signal: AbortSignal) {
  await sleep(ms, undefined, { signal }).catch(() => undefined);
}
