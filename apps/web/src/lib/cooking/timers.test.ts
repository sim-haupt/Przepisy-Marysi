import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  adjustTimer,
  isFinished,
  pauseTimer,
  putTimer,
  remainingOf,
  removeAllTimers,
  removeTimer,
  resumeTimer,
  startTimer,
  useTimers,
} from "./timers";

const START = new Date("2026-12-28T12:00:00Z").getTime();
const timer = (id: string, seconds = 60) => ({
  id,
  recipeId: "r",
  recipeName: "Sernik",
  stepNumber: 1,
  seconds,
});

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  removeAllTimers();
});
afterEach(() => vi.useRealTimers());

function show() {
  const { result, unmount } = renderHook(() => useTimers());
  const left = () =>
    result.current.timers.map((timer) => remainingOf(timer, result.current.now) / 1000);
  return { result, left, unmount };
}

it("several timers run at the same time and end by the clock", () => {
  const { result, left } = show();
  act(() => {
    startTimer(timer("a", 60));
    startTimer(timer("b", 90));
  });
  expect(left()).toEqual([60, 90]);
  act(() => void vi.advanceTimersByTime(60_000));
  expect(left()).toEqual([0, 30]);
  expect(result.current.timers.map((timer) => isFinished(timer, Date.now()))).toEqual([
    true,
    false,
  ]);
});

it("a page that was asleep shows the right time at once", () => {
  const { left } = show();
  act(() => startTimer(timer("a", 600)));
  // The clock went on, but no code has run.
  vi.setSystemTime(START + 480_000);
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(left()).toEqual([120]);
});

it("pauses, goes on, and changes its time", () => {
  const { left } = show();
  act(() => startTimer(timer("a", 300)));
  act(() => void vi.advanceTimersByTime(100_000));
  act(() => pauseTimer("a"));
  act(() => void vi.advanceTimersByTime(500_000));
  expect(left()).toEqual([200]);
  act(() => adjustTimer("a", 60));
  expect(left()).toEqual([260]);
  act(() => resumeTimer("a"));
  act(() => adjustTimer("a", -60));
  expect(left()).toEqual([200]);
  act(() => adjustTimer("a", -200));
  expect(left(), "it cannot be shortened to nothing").toEqual([200]);
});

it("a timer that has ended runs again with the added time", () => {
  const { left } = show();
  act(() => startTimer(timer("a", 60)));
  act(() => void vi.advanceTimersByTime(300_000));
  act(() => adjustTimer("a", 60));
  expect(left()).toEqual([60]);
});

it("a cancelled timer comes back with the time that has really passed", () => {
  const { result, left } = show();
  act(() => startTimer(timer("a", 60)));
  const cancelled = result.current.timers[0]!;
  act(() => removeTimer("a"));
  expect(left()).toEqual([]);
  act(() => void vi.advanceTimersByTime(10_000));
  act(() => putTimer(cancelled));
  expect(left()).toEqual([50]);
});

it("timers survive a reload, and very old ones are forgotten", async () => {
  startTimer(timer("a", 60));
  startTimer(timer("b", 14 * 3600));
  vi.setSystemTime(START + 13 * 3_600_000);
  vi.resetModules();
  const fresh = await import("./timers");
  const { result } = renderHook(() => fresh.useTimers());
  expect(result.current.timers.map(({ id }) => id)).toEqual(["b"]);
  expect(remainingOf(result.current.timers[0]!, result.current.now)).toBe(3_600_000);
});

it("damaged storage does no harm, and changes of another tab arrive", () => {
  const { result, left } = show();
  localStorage.setItem("cooking-timers", "{");
  act(() => startTimer(timer("a", 60)));
  expect(left()).toEqual([60]);
  localStorage.removeItem("cooking-timers");
  act(
    () =>
      void window.dispatchEvent(new StorageEvent("storage", { key: "cooking-timers" })),
  );
  expect(result.current.timers).toEqual([]);
});

it("works without storage", () => {
  const { left } = show();
  const blocked = () => {
    throw new Error("blocked");
  };
  const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  act(() => startTimer(timer("a", 60)));
  act(() => startTimer(timer("b", 90)));
  expect(left()).toEqual([60, 90]);
  get.mockRestore();
  set.mockRestore();
});

it("a timer without a step is remembered like the others", () => {
  const { result } = show();
  act(() => startTimer({ ...timer("custom:1", 90), stepNumber: null }));
  expect(JSON.parse(localStorage.getItem("cooking-timers")!)).toHaveLength(1);
  act(() => void window.dispatchEvent(new StorageEvent("storage", { key: null })));
  expect(result.current.timers[0]).toMatchObject({ stepNumber: null, seconds: 90 });
});
