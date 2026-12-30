import { useSyncExternalStore } from "react";
import { z } from "zod";
import { formatDuration } from "./durations";

/*
 * The kitchen timers of this device. A running timer is only the moment when it ends, so it stays
 * right while the page sleeps, is reloaded or is closed. Nothing here needs a connection.
 */

const timerSchema = z.object({
  /** The step and the time that it was started for, with one timer for each. Or a custom one. */
  id: z.string(),
  recipeId: z.string(),
  recipeName: z.string(),
  /** Null for a time that the user has chosen freely. */
  stepNumber: z.number().nullable(),
  /** What was chosen at the start, in seconds. */
  seconds: z.number().positive(),
  /** Null while it is paused. */
  endsAt: z.number().nullable(),
  /** What is left while it is paused. */
  remainingMs: z.number(),
});

export type CookingTimer = z.infer<typeof timerSchema>;

const STORAGE_KEY = "cooking-timers";
/** A timer that ended yesterday helps nobody. */
const FORGET_AFTER_MS = 12 * 3_600_000;
const TICK_MS = 200;

type Snapshot = { timers: CookingTimer[]; now: number };

const EMPTY: Snapshot = { timers: [], now: 0 };
const listeners = new Set<() => void>();
let snapshot: Snapshot | undefined;
let ticking: ReturnType<typeof setInterval> | undefined;

export const remainingOf = ({ endsAt, remainingMs }: CookingTimer, now: number) =>
  endsAt === null ? remainingMs : endsAt - now;

export const isFinished = (timer: CookingTimer, now: number) =>
  timer.endsAt !== null && timer.endsAt <= now;

/** What a timer is for: "Krok 3, Sernik". */
export const placeOf = ({ recipeName, stepNumber, seconds }: CookingTimer) =>
  `${stepNumber === null ? `Minutnik ${formatDuration(seconds)}` : `Krok ${stepNumber}`}, ${recipeName}`;

/** One press adds or takes away an amount that fits the timer. */
export const adjustmentOf = ({ seconds }: CookingTimer) =>
  seconds < 120 ? 10 : seconds >= 3600 ? 300 : 60;

function readStored(): CookingTimer[] | undefined {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const timers = stored ? z.array(timerSchema).parse(JSON.parse(stored)) : [];
    const oldest = Date.now() - FORGET_AFTER_MS;
    return timers.filter(({ endsAt }) => endsAt === null || endsAt > oldest);
  } catch {
    // Storage is blocked or damaged. The timers of this page go on.
    return undefined;
  }
}

/** Changes on the screen only once a second, and when a timer ends. */
const seen = ({ timers, now }: Snapshot) =>
  timers.map((timer) => Math.ceil(Math.max(remainingOf(timer, now), 0) / 1000)).join();

function tick() {
  const next = { timers: snapshot!.timers, now: Date.now() };
  if (seen(next) === seen(snapshot!)) return;
  show(next.timers);
}

function show(timers: CookingTimer[]) {
  snapshot = { timers, now: Date.now() };
  const isRunning = timers.some(
    ({ endsAt }) => endsAt !== null && endsAt > snapshot!.now,
  );
  if (isRunning && listeners.size > 0) ticking ??= setInterval(tick, TICK_MS);
  else {
    clearInterval(ticking);
    ticking = undefined;
  }
  listeners.forEach((listener) => listener());
}

const current = () => (snapshot ??= { timers: readStored() ?? [], now: Date.now() });

export const getTimers = () => current().timers;

function change(update: (timers: CookingTimer[]) => CookingTimer[]) {
  // Another tab can have changed them.
  const timers = update(readStored() ?? current().timers);
  try {
    if (timers.length > 0) localStorage.setItem(STORAGE_KEY, JSON.stringify(timers));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without storage the timers last until the page is closed.
  }
  show(timers);
}

const changeOne = (id: string, update: (timer: CookingTimer) => CookingTimer) =>
  change((timers) => timers.map((timer) => (timer.id === id ? update(timer) : timer)));

/** Starts a timer, or puts one back that was cancelled by mistake. */
export const putTimer = (timer: CookingTimer) =>
  change((timers) => [...timers.filter(({ id }) => id !== timer.id), timer]);

export function startTimer(
  timer: Pick<CookingTimer, "id" | "recipeId" | "recipeName" | "stepNumber" | "seconds">,
) {
  const remainingMs = timer.seconds * 1000;
  putTimer({ ...timer, endsAt: Date.now() + remainingMs, remainingMs });
}

export const pauseTimer = (id: string) =>
  changeOne(id, (timer) => {
    const remainingMs = remainingOf(timer, Date.now());
    return remainingMs > 0 ? { ...timer, endsAt: null, remainingMs } : timer;
  });

export const resumeTimer = (id: string) =>
  changeOne(id, (timer) =>
    timer.endsAt === null ? { ...timer, endsAt: Date.now() + timer.remainingMs } : timer,
  );

/** Adds or takes away seconds. A timer that has ended starts again with what is added. */
export const adjustTimer = (id: string, seconds: number) =>
  changeOne(id, (timer) => {
    const remainingMs = Math.max(remainingOf(timer, Date.now()), 0) + seconds * 1000;
    if (remainingMs <= 0) return timer;
    return timer.endsAt === null
      ? { ...timer, remainingMs }
      : { ...timer, endsAt: Date.now() + remainingMs };
  });

export const removeTimer = (id: string) =>
  change((timers) => timers.filter((timer) => timer.id !== id));

/** For a device that has lost its access. */
export const removeAllTimers = () => change(() => []);

function reload(event: StorageEvent) {
  if (event.key === STORAGE_KEY || event.key === null) show(readStored() ?? []);
}

/** A page that was asleep shows the right time at once. */
const wake = () => show(current().timers);

/** Also called every second while a timer runs. */
export function subscribeToTimers(listener: () => void) {
  if (listeners.size === 0) {
    window.addEventListener("storage", reload);
    window.addEventListener("pageshow", wake);
    document.addEventListener("visibilitychange", wake);
  }
  listeners.add(listener);
  if (!ticking) wake();
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("storage", reload);
    window.removeEventListener("pageshow", wake);
    document.removeEventListener("visibilitychange", wake);
    clearInterval(ticking);
    ticking = undefined;
  };
}

/** All timers and the time that belongs to them, in the order in which they were started. */
export const useTimers = (): Snapshot =>
  useSyncExternalStore(subscribeToTimers, current, () => EMPTY);
