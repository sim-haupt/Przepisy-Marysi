import { pushKeyEndpoint, timerNotificationsEndpoint } from "@przepisy/shared";
import { useSyncExternalStore } from "react";
import { api } from "../api";
import { isRefusedWith } from "../api/client";
import { type CookingTimer, getTimers, placeOf, subscribeToTimers } from "./timers";

/*
 * Notifications for timers that end while the cookbook is closed or the screen is dark. No page runs
 * then, so the API sends them. This file tells it which timers are running, after every change.
 * The timers themselves stay on the device and work without all of this.
 */

export type NotificationState =
  | "on"
  /** Can be switched on. */
  | "off"
  /** The user or the settings of the device do not allow it. */
  | "denied"
  /** An iPhone or iPad allows it only for an icon on the home screen. */
  | "home-screen"
  | "unsupported";

type Snapshot = {
  state: NotificationState;
  /** The question of the browser is open, or the answer is being carried out. */
  isBusy: boolean;
  /** Switching on has failed. */
  hasFailed: boolean;
  /** The API does not know the newest timers, so nobody may rely on a notification. */
  isMissing: boolean;
};

const ASKED_KEY = "timer-notifications-asked";
/** Set while the API may have timers of this browser, so that they can be cancelled after a reload. */
const PLANNED_KEY = "timer-notifications-planned";
const TRY_AGAIN_MS = 15_000;
const WORKER_PATIENCE_MS = 10_000;

const INITIAL: Snapshot = {
  state: "unsupported",
  isBusy: false,
  hasFailed: false,
  isMissing: false,
};
let snapshot = INITIAL;
const listeners = new Set<() => void>();
let subscription: PushSubscription | undefined;
/** The timers that the API knows, or undefined when that is not certain. */
let sent: string | undefined;
let isSending = false;
let isWatching = false;
let again: ReturnType<typeof setTimeout> | undefined;

function set(change: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...change };
  listeners.forEach((listener) => listener());
}

const storage = {
  has(key: string) {
    try {
      return localStorage.getItem(key) !== null;
    } catch {
      return false;
    }
  },
  mark(key: string, isSet: boolean) {
    try {
      if (isSet) localStorage.setItem(key, "1");
      else localStorage.removeItem(key);
    } catch {
      // Without storage, the question may come again, and a reload may leave a planned message.
    }
  },
};

/** An iPad says that it is a Mac, but no Mac has a touchscreen. */
const isApplePhone = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function detect(): NotificationState {
  const isPossible =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!isPossible) {
    const isOnHomeScreen =
      (navigator as { standalone?: boolean }).standalone === true ||
      matchMedia("(display-mode: standalone)").matches;
    return isApplePhone() && !isOnHomeScreen ? "home-screen" : "unsupported";
  }
  // There is no service worker in development.
  if (process.env.NODE_ENV === "development") return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return Notification.permission === "granted" && subscription ? "on" : "off";
}

/** Gets the address of this browser. An iPhone can forget it, so this happens at each start. */
async function connect() {
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("No service worker")), WORKER_PATIENCE_MS),
    ),
  ]);
  const known = await registration.pushManager.getSubscription();
  if (known) {
    subscription = known;
    return;
  }
  subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: (await api.request(pushKeyEndpoint)).publicKey,
  });
  // The API knows nothing about a new address.
  sent = undefined;
}

/** Call it while handling a press, because browsers ask the question only then. */
export async function enableNotifications() {
  if (snapshot.isBusy) return;
  storage.mark(ASKED_KEY, true);
  set({ isBusy: true, hasFailed: false });
  try {
    if (Notification.permission === "default") await Notification.requestPermission();
    if (Notification.permission === "granted") await connect();
  } catch {
    set({ hasFailed: true });
  }
  set({ isBusy: false, state: detect() });
  void send();
}

/** The first timer is the moment when the question makes sense. It is asked once by itself. */
export function offerNotifications() {
  if (snapshot.state !== "off" || Notification.permission !== "default") return;
  if (!storage.has(ASKED_KEY)) void enableNotifications();
}

/** The same until the user changes a timer. One that ends by itself changes nothing. */
const planned = (timers: CookingTimer[]) =>
  timers.filter(({ endsAt }) => endsAt !== null);
const sign = (timers: CookingTimer[]) =>
  JSON.stringify(planned(timers).map(({ id, endsAt }) => [id, endsAt]));

async function send() {
  if (isSending || !isWatching || !subscription) return;
  isSending = true;
  clearTimeout(again);
  try {
    while (sent !== sign(getTimers())) {
      const timers = getTimers();
      const isEmpty = planned(timers).length === 0;
      if (!isEmpty) storage.mark(PLANNED_KEY, true);
      const now = Date.now();
      await api.request(timerNotificationsEndpoint, {
        body: {
          subscription: subscription.toJSON() as {
            endpoint: string;
            keys: { p256dh: string; auth: string };
          },
          timers: planned(timers)
            .filter(({ endsAt }) => endsAt! > now)
            .map((timer) => ({
              id: timer.id,
              endsInMs: Math.ceil(timer.endsAt! - now),
              text: placeOf(timer).slice(0, 400),
              recipeId: timer.recipeId,
            })),
        },
      });
      sent = sign(timers);
      if (isEmpty) storage.mark(PLANNED_KEY, false);
    }
    if (snapshot.isMissing) set({ isMissing: false });
  } catch (error) {
    // The request may have arrived although its answer has not.
    sent = undefined;
    set({ isMissing: true });
    if (isWatching && !isRefusedWith(error, "DEVICE_NOT_AUTHORIZED"))
      again = setTimeout(() => void send(), TRY_AGAIN_MS);
  } finally {
    isSending = false;
  }
}

/** Follows the timers for as long as the cookbook is open. Returns a function that stops. */
export function watchTimerNotifications(): () => void {
  isWatching = true;
  sent = storage.has(PLANNED_KEY) ? undefined : "[]";
  set({ state: detect() });

  const look = () => {
    if (document.visibilityState !== "visible") return;
    // The user may come back from the settings of the device.
    set({ state: detect() });
    void start();
  };
  async function start() {
    if (snapshot.isBusy || detect() !== "off" || Notification.permission !== "granted")
      return send();
    try {
      await connect();
      set({ state: detect(), hasFailed: false });
    } catch {
      // The button is still there.
    }
    return send();
  }

  const stop = subscribeToTimers(() => void send());
  const retry = () => void start();
  window.addEventListener("online", retry);
  document.addEventListener("visibilitychange", look);
  void start();
  return () => {
    isWatching = false;
    clearTimeout(again);
    stop();
    window.removeEventListener("online", retry);
    document.removeEventListener("visibilitychange", look);
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useTimerNotifications = (): Snapshot =>
  useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => INITIAL,
  );
