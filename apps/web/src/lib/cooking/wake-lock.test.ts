import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createWakeLock, type WakeLockState } from "./wake-lock";

let visibility: DocumentVisibilityState;
const locks: FakeLock[] = [];

class FakeLock extends EventTarget {
  released = false;
  release() {
    if (!this.released) {
      this.released = true;
      this.dispatchEvent(new Event("release"));
    }
    return Promise.resolve();
  }
}

const request = vi.fn(() => {
  const lock = new FakeLock();
  locks.push(lock);
  return Promise.resolve(lock);
});

beforeEach(() => {
  visibility = "visible";
  locks.length = 0;
  request.mockClear();
  vi.stubGlobal("navigator", { wakeLock: { request } });
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});
afterEach(() => vi.restoreAllMocks());

const settle = () => new Promise((resolve) => setTimeout(resolve));
async function look(state: DocumentVisibilityState) {
  visibility = state;
  // The browser takes the permission back before anybody hears of the change.
  if (state === "hidden") await locks.at(-1)?.release();
  document.dispatchEvent(new Event("visibilitychange"));
  await settle();
}

function create() {
  const states: WakeLockState[] = [];
  return { states, lock: createWakeLock((state) => states.push(state)) };
}

it("is on only after the device has agreed, and off at the end", async () => {
  const { states, lock } = create();
  lock.toggle(true);
  expect(states).toEqual(["off"]);
  await settle();
  expect(states.at(-1)).toBe("on");
  lock.toggle(false);
  expect(states.at(-1)).toBe("off");
  expect(locks[0]!.released).toBe(true);
  lock.end();
});

it("asks again when the user returns", async () => {
  const { states, lock } = create();
  lock.toggle(true);
  await settle();
  await look("hidden");
  expect(states.at(-1)).toBe("off");
  await look("visible");
  expect(states.at(-1)).toBe("on");
  expect(request).toHaveBeenCalledTimes(2);
  lock.end();
  expect(locks.every(({ released }) => released)).toBe(true);
  await look("visible");
  expect(request, "nothing is asked after leaving").toHaveBeenCalledTimes(2);
});

it("says so when the device refuses or changes its mind", async () => {
  request.mockRejectedValueOnce(new DOMException("battery", "NotAllowedError"));
  const { states, lock } = create();
  lock.toggle(true);
  await settle();
  expect(states.at(-1)).toBe("refused");
  lock.toggle(true);
  await settle();
  expect(states.at(-1)).toBe("on");
  await locks.at(-1)!.release();
  expect(states.at(-1)).toBe("refused");
  lock.end();
});

it("gives back a permission that came too late", async () => {
  const { states, lock } = create();
  lock.toggle(true);
  lock.toggle(false);
  await settle();
  expect(locks[0]!.released).toBe(true);
  expect(states).not.toContain("on");
  lock.end();
});
