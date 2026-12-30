import { beforeEach, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("../api", () => ({ api: { request } }));

type Body = { body?: { timers: { id: string; endsInMs: number; text: string }[] } };
const plans = () =>
  (request.mock.calls as [unknown, Body?][]).flatMap(([, input]) =>
    input?.body ? [input.body.timers.map(({ id, text }) => `${id}: ${text}`)] : [],
  );
const timer = (id: string) => ({
  id,
  recipeId: "r",
  recipeName: "Sernik",
  stepNumber: 1,
  seconds: 60,
});

let permission: string;
let subscribe: ReturnType<typeof vi.fn>;
let ask: ReturnType<typeof vi.fn>;

async function load() {
  vi.resetModules();
  const notifications = await import("./timer-notifications");
  const timers = await import("./timers");
  return { ...notifications, ...timers };
}

beforeEach(() => {
  localStorage.clear();
  request.mockReset().mockResolvedValue({ publicKey: "key" });
  permission = "default";
  subscribe = vi.fn(() =>
    Promise.resolve({ toJSON: () => ({ endpoint: "https://push", keys: {} }) }),
  );
  ask = vi.fn(() => {
    permission = "granted";
    return Promise.resolve();
  });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", {
    get permission() {
      return permission;
    },
    requestPermission: ask,
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      ready: Promise.resolve({
        pushManager: { getSubscription: () => Promise.resolve(null), subscribe },
      }),
    },
  });
});

it("asks at the first timer and then tells the API about every change", async () => {
  const app = await load();
  const stop = app.watchTimerNotifications();
  expect(subscribe).not.toHaveBeenCalled();
  app.offerNotifications();
  app.startTimer(timer("a"));
  await vi.waitFor(() => expect(plans().at(-1)).toEqual(["a: Krok 1, Sernik"]));
  app.startTimer({ ...timer("b"), stepNumber: null });
  await vi.waitFor(() => expect(plans().at(-1)).toHaveLength(2));
  expect(plans().at(-1)).toContain("b: Minutnik 1 min, Sernik");
  app.pauseTimer("a");
  await vi.waitFor(() => expect(plans().at(-1)).toHaveLength(1));
  app.removeTimer("b");
  await vi.waitFor(() => expect(plans().at(-1)).toEqual([]));
  stop();
});

it("does not ask again by itself after the question was closed", async () => {
  const app = await load();
  ask.mockResolvedValue("default");
  const stop = app.watchTimerNotifications();
  app.offerNotifications();
  await vi.waitFor(() => expect(ask).toHaveBeenCalledOnce());
  await new Promise((resolve) => setTimeout(resolve));
  app.offerNotifications();
  expect(ask).toHaveBeenCalledOnce();
  expect(subscribe).not.toHaveBeenCalled();
  stop();
});

it("cancels after a reload what could not be cancelled before", async () => {
  permission = "granted";
  const before = await load();
  const stopBefore = before.watchTimerNotifications();
  before.startTimer(timer("a"));
  await vi.waitFor(() => expect(plans().at(-1)).toHaveLength(1));
  request.mockRejectedValue(new Error("offline"));
  before.removeTimer("a");
  await vi.waitFor(() => expect(plans().at(-1)).toEqual([]));
  stopBefore();

  request.mockReset().mockResolvedValue({ publicKey: "key" });
  const after = await load();
  const stop = after.watchTimerNotifications();
  await vi.waitFor(() => expect(plans()).toEqual([[]]));
  stop();
});
