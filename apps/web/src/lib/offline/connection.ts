import { deviceSessionEndpoint } from "@przepisy/shared";
import { useSyncExternalStore } from "react";

/*
 * Whether the cookbook can be reached. Browsers only know whether the device has a network, and
 * not whether it leads anywhere. So a failed request makes this ask the API, and it keeps asking
 * until an answer arrives.
 */

export type Connection =
  | "online"
  /** Nothing can be reached. */
  | "offline"
  /** The internet works, but the cookbook does not answer. */
  | "unavailable";

const PING_PATH = `/api${deviceSessionEndpoint.path}`;
const PING_TIMEOUT_MS = 8_000;
/** Waits between two questions. The last one repeats. */
const PAUSES_MS = [2_000, 5_000, 10_000, 20_000, 30_000];

let current: Connection = "online";
let attempts = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let asking: Promise<void> | undefined;
/** The browser has reported a change since the question was asked, so its answer is old. */
let isOutdated = false;
const listeners = new Set<() => void>();

function set(next: Connection) {
  if (next === current) return;
  current = next;
  listeners.forEach((listener) => listener());
}

async function ask(): Promise<Connection> {
  try {
    const { status, headers } = await fetch(PING_PATH, {
      cache: "no-store",
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    if (status >= 500) return "unavailable";
    // Any JSON comes from the API, also the answer that access has ended. A page does not: a Wi-Fi
    // that asks to sign in first answers everything with one.
    return headers.get("content-type")?.includes("json") ? "online" : "offline";
  } catch {
    return "offline";
  }
}

async function askUntilCurrent(): Promise<Connection> {
  let answer: Connection;
  do {
    isOutdated = false;
    answer = await ask();
  } while (isOutdated);
  return answer;
}

/** Finds out how things are now, and asks again later while there is no connection. */
export function checkConnection(): Promise<void> {
  clearTimeout(timer);
  asking ??= askUntilCurrent()
    .then((answer) => {
      set(answer);
      if (answer === "online") {
        attempts = 0;
        return;
      }
      const pause = PAUSES_MS[Math.min(attempts++, PAUSES_MS.length - 1)];
      timer = setTimeout(() => void checkConnection(), pause);
    })
    .finally(() => (asking = undefined));
  return asking;
}

export const getConnection = () => current;

export function subscribeToConnection(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useConnection = (): Connection =>
  useSyncExternalStore(subscribeToConnection, getConnection, () => "online");

/** Follows what the browser says. Returns a function that stops. */
export function watchConnection() {
  const goOffline = () => {
    isOutdated = true;
    set("offline");
    void checkConnection();
  };
  const goOnline = () => {
    isOutdated = true;
    attempts = 0;
    void checkConnection();
  };
  const look = () => {
    if (document.visibilityState === "visible" && current !== "online") goOnline();
  };
  if (!navigator.onLine) goOffline();
  else if (current !== "online") goOnline();
  window.addEventListener("offline", goOffline);
  window.addEventListener("online", goOnline);
  document.addEventListener("visibilitychange", look);
  return () => {
    window.removeEventListener("offline", goOffline);
    window.removeEventListener("online", goOnline);
    document.removeEventListener("visibilitychange", look);
    clearTimeout(timer);
  };
}
