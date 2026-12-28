import type { RecipeDetails } from "@przepisy/shared";
import type { QueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { DEVICE_SESSION_KEY } from "../device-session";
import { CATEGORIES_KEY, refreshRecipes, TAGS_KEY } from "../recipes";
import { getConnection, subscribeToConnection, watchConnection } from "./connection";
import { registerServiceWorker } from "./service-worker";
import { protectStorage } from "./storage-space";
import { followOtherTabs, showStoredStatus, synchronize } from "./synchronize";
import { sendWaitingRecipes } from "./waiting-recipes";

/*
 * Decides when this device talks to the API about its copy: when the cookbook opens, when the
 * user comes back to it, when the connection returns, after something was saved, and now and then
 * while it is open. Nothing happens while nobody looks at the page.
 */

const EVERY_MS = 5 * 60_000;
/** When a waiting recipe could not be sent although there is a connection. */
const AGAIN_MS = 30_000;
/** Coming back sooner than this changes nothing. */
const FRESH_MS = 60_000;
/** Lets the page that follows a saved recipe load first. */
const AFTER_CHANGE_MS = 2_000;

let updateNow: (() => Promise<void>) | undefined;

/** For the button of the status page. */
export const updateCopyNow = () => updateNow?.();

/** Only for an authorized device. Returns a function that stops. */
export function keepUp(
  queryClient: QueryClient,
  onSaved: (recipe: RecipeDetails) => void,
): () => void {
  let isStopped = false;
  let updatedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function updateIn(ms: number) {
    clearTimeout(timer);
    if (!isStopped) timer = setTimeout(() => void update(), ms);
  }

  function refresh() {
    refreshRecipes(queryClient);
    void queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY });
    void queryClient.invalidateQueries({ queryKey: TAGS_KEY });
  }

  /** Asks again whether this device is authorized. A "no" empties everything on it. */
  function checkSession() {
    // A refused device has nothing left to empty, and two tabs would ask each other forever.
    if (queryClient.getQueryState(DEVICE_SESSION_KEY)?.status === "error") return;
    void queryClient.invalidateQueries({ queryKey: DEVICE_SESSION_KEY });
  }

  async function update() {
    clearTimeout(timer);
    if (isStopped || getConnection() !== "online") return;
    if (document.visibilityState === "hidden") return;
    updatedAt = Date.now();
    let next = EVERY_MS;
    try {
      // What the user has written goes first, so that the copy contains it afterwards.
      if (!(await sendWaitingRecipes(queryClient, onSaved))) next = AGAIN_MS;
      if (await synchronize()) refresh();
    } catch (error) {
      if (error instanceof ApiError && error.code === "DEVICE_NOT_AUTHORIZED") {
        checkSession();
      }
    }
    updateIn(next);
  }

  const look = () => {
    if (document.visibilityState !== "visible") return;
    updateIn(Math.max(0, updatedAt + FRESH_MS - Date.now()));
  };

  let connection = getConnection();
  const followConnection = () => {
    const before = connection;
    connection = getConnection();
    if (connection !== "online" || before === "online") return;
    // The screen may show the copy.
    checkSession();
    refresh();
    void update();
  };

  void registerServiceWorker();
  void protectStorage();
  void showStoredStatus();
  const stops = [
    watchConnection(),
    subscribeToConnection(followConnection),
    followOtherTabs(checkSession),
    queryClient.getMutationCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "success") {
        updateIn(AFTER_CHANGE_MS);
      }
    }),
  ];
  document.addEventListener("visibilitychange", look);
  updateNow = update;
  void update();

  return () => {
    isStopped = true;
    clearTimeout(timer);
    stops.forEach((stop) => stop());
    document.removeEventListener("visibilitychange", look);
    if (updateNow === update) updateNow = undefined;
  };
}
