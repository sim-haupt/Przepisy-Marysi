import {
  type CollectionState,
  collectionStateEndpoint,
  COPIED_RECIPES_PER_REQUEST,
  copiedRecipesEndpoint,
  type CopiedRecipe,
} from "@przepisy/shared";
import { useSyncExternalStore } from "react";
import { api } from "../api";
import { ApiError } from "../api/client";
import { forgetLoadedCopy } from "./collection-copy";
import { changeCopy, emptyCopy, type Labels, readCopy } from "./copy-database";
import { isUnreachable } from "./online-first";
import {
  canKeepPhotos,
  dropAllPhotos,
  dropPhotos,
  keepPhoto,
  keptPhotos,
  PhotoError,
  type WantedPhoto,
  wantedPhoto,
} from "./photo-cache";
import { hasRoomFor, isStorageFull } from "./storage-space";

/*
 * Keeps the copy on this device the same as the collection. The API is always right: the copy
 * takes over what is new, changed or deleted there and never sends anything back. What the user
 * writes without a connection goes the other way, through waiting-recipes.ts.
 *
 * Texts come first, then photographs of dishes, then originals, as far as there is room.
 */

export type SyncStatus = {
  isRunning: boolean;
  /** When the copy was last the same as the collection. */
  syncedAt: number | null;
  recipes: { kept: number; total: number };
  photos: { kept: number; total: number };
  problem:
    | null
    /** Not even all texts have room. */
    | "full"
    /** All recipes are here, but not all photographs. */
    | "photos-full"
    /** The browser does not allow to store anything. */
    | "blocked"
    /** Something went wrong. It is tried again. */
    | "failed";
};

const NOTHING: SyncStatus = {
  isRunning: false,
  syncedAt: null,
  recipes: { kept: 0, total: 0 },
  photos: { kept: 0, total: 0 },
  problem: null,
};

let status = NOTHING;
const listeners = new Set<() => void>();

function report(change: Partial<SyncStatus>) {
  status = { ...status, ...change };
  listeners.forEach((listener) => listener());
}

export const useSyncStatus = (): SyncStatus =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
    () => NOTHING,
  );

/** What a new state of the collection means for the copy. */
export function compareWithCopy(
  recipes: CollectionState["recipes"],
  copied: Pick<CopiedRecipe, "id" | "version">[],
): { load: string[]; remove: string[] } {
  const versions = new Map(copied.map(({ id, version }) => [id, version]));
  const present = new Set(recipes.map(({ id }) => id));
  return {
    // Any other version, also a lower one: after a backup was restored, the API is still right.
    load: recipes
      .filter(({ id, version }) => versions.get(id) !== version)
      .map((r) => r.id),
    remove: copied.filter(({ id }) => !present.has(id)).map(({ id }) => id),
  };
}

// --- Other tabs -------------------------------------------------------------

const CHANNEL = "cookbook-copy";
type News = "changed" | "ended";
let channel: BroadcastChannel | undefined;

/** Follows what other tabs do with the copy. `onEnd` runs when one has lost its access. */
export function followOtherTabs(onEnd: () => void) {
  if (!("BroadcastChannel" in window)) return () => undefined;
  const opened = new BroadcastChannel(CHANNEL);
  channel = opened;
  opened.onmessage = ({ data }: MessageEvent<News>) => {
    forgetLoadedCopy();
    if (data !== "ended") return;
    running?.stop.abort();
    onEnd();
  };
  return () => {
    opened.close();
    if (channel === opened) channel = undefined;
  };
}

const tell = (news: News) => channel?.postMessage(news);

// --- Running ----------------------------------------------------------------

let running: { stop: AbortController; done: Promise<boolean> } | undefined;
/** Something may have changed while it was running. */
let isWantedAgain = false;

/**
 * Brings the copy up to date. True if recipes or labels were different. Asking during a run starts
 * another one afterwards. Fails only when access has ended.
 */
export function synchronize(): Promise<boolean> {
  if (running) {
    isWantedAgain = true;
    return running.done;
  }
  const stop = new AbortController();
  const done = (async () => {
    let hasChanged = false;
    try {
      do {
        isWantedAgain = false;
        hasChanged = (await inOneTab(() => run(stop.signal))) || hasChanged;
      } while (isWantedAgain && !stop.signal.aborted);
    } finally {
      running = undefined;
      report({ isRunning: false });
    }
    return hasChanged;
  })();
  running = { stop, done };
  return done;
}

/** Two tabs would load everything twice. */
async function inOneTab(work: () => Promise<boolean>): Promise<boolean> {
  const locks = navigator.locks as LockManager | undefined;
  return locks ? await locks.request("cookbook-copy", work) : work();
}

async function run(signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted();
  report({ isRunning: true });
  try {
    const { recipes, hasChanged } = await copyRecipes(signal);
    await copyPhotos(recipes, signal);
    return hasChanged;
  } catch (error) {
    if (signal.aborted) return false;
    if (error instanceof ApiError && error.code === "DEVICE_NOT_AUTHORIZED") throw error;
    // Without a connection there is nothing wrong with the copy.
    if (!isUnreachable(error)) {
      const isBlocked = error instanceof DOMException && !isStorageFull(error);
      report({
        problem: isStorageFull(error) ? "full" : isBlocked ? "blocked" : "failed",
      });
    }
    return false;
  }
}

/** Writes, and makes room among the photographs when there is none. */
async function write(change: Parameters<typeof changeCopy>[0]) {
  try {
    await changeCopy(change);
  } catch (error) {
    if (!isStorageFull(error)) throw error;
    await dropAllPhotos();
    await changeCopy(change);
  }
  forgetLoadedCopy();
}

async function copyRecipes(signal: AbortSignal) {
  const { recipes: before, state } = await readCopy();
  // Known before the first answer, in case there is none.
  if (state && status.recipes.kept === 0) {
    const kept = before.length;
    report({ syncedAt: state.syncedAt, recipes: { kept, total: kept } });
  }
  const now = await api.request(collectionStateEndpoint, { signal });
  const labels: Labels = { categories: now.categories, tags: now.tags };
  const { load, remove } = compareWithCopy(now.recipes, before);
  const hasChanged =
    load.length > 0 ||
    remove.length > 0 ||
    JSON.stringify(labels) !==
      JSON.stringify({ categories: state?.categories, tags: state?.tags });

  const kept = new Map(before.map((recipe) => [recipe.id, recipe]));
  const removeKept = (ids: string[]) => ids.forEach((id) => kept.delete(id));
  const showKept = () =>
    report({ recipes: { kept: kept.size, total: now.recipes.length } });

  signal.throwIfAborted();
  removeKept(remove);
  await write({ remove, state: { ...labels, syncedAt: state?.syncedAt ?? null } });
  report({ syncedAt: state?.syncedAt ?? null });
  showKept();

  for (let start = 0; start < load.length; start += COPIED_RECIPES_PER_REQUEST) {
    const ids = load.slice(start, start + COPIED_RECIPES_PER_REQUEST);
    const { recipes } = await api.request(copiedRecipesEndpoint, {
      signal,
      query: { id: ids },
    });
    const found = new Set(recipes.map(({ id }) => id));
    // Deleted in this moment.
    const gone = ids.filter((id) => !found.has(id));
    signal.throwIfAborted();
    await write({ put: recipes, remove: gone });
    recipes.forEach((recipe) => kept.set(recipe.id, recipe));
    removeKept(gone);
    showKept();
  }

  const syncedAt = Date.now();
  signal.throwIfAborted();
  await write({ state: { ...labels, syncedAt } });
  report({ syncedAt, problem: null });
  tell("changed");
  return { recipes: [...kept.values()], hasChanged };
}

/** One photograph after the other. The API allows 600 requests a minute, and the user needs most of them. */
const PHOTO_PAUSE_MS = 300;

async function copyPhotos(recipes: CopiedRecipe[], signal: AbortSignal) {
  if (!canKeepPhotos()) return;
  // Newest first, because those are most likely to be cooked soon.
  const inOrder = recipes.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  const unique = (photos: WantedPhoto[]) => [
    ...new Map(photos.map((photo) => [photo.key, photo])).values(),
  ];
  const dishes = unique(
    inOrder.flatMap(({ dishPhoto }) => (dishPhoto ? wantedPhoto(dishPhoto) : [])),
  );
  const originals = unique(
    inOrder.flatMap(({ originalPhotos }) => originalPhotos.map(wantedPhoto)),
  );
  const wanted = new Set([...dishes, ...originals].map(({ key }) => key));

  const kept = await keptPhotos();
  const old = [...kept].filter((key) => !wanted.has(key));
  await dropPhotos(old);
  old.forEach((key) => kept.delete(key));
  const showKept = () => report({ photos: { kept: kept.size, total: wanted.size } });
  showKept();

  /** False when not all of them have room. */
  async function keepAll(photos: WantedPhoto[], kind: "dishes" | "originals") {
    for (const photo of photos.filter(({ key }) => !kept.has(key))) {
      signal.throwIfAborted();
      // A changed text goes first. The next run continues with the photographs.
      if (isWantedAgain) return true;
      if (!(await hasRoomFor(kind))) return false;
      try {
        if (!(await keepPhoto(photo, signal))) return false;
        kept.add(photo.key);
        showKept();
      } catch (error) {
        // Deleted or damaged. The others are still wanted.
        if (error instanceof PhotoError && error.status === 404) continue;
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, PHOTO_PAUSE_MS));
    }
    return true;
  }

  try {
    let hasRoom = await keepAll(dishes, "dishes");
    if (!hasRoom) {
      // A dish matters more than the preview of an original.
      const extra = originals.filter(({ key }) => kept.has(key)).map(({ key }) => key);
      if (extra.length > 0) {
        await dropPhotos(extra);
        extra.forEach((key) => kept.delete(key));
        hasRoom = await keepAll(dishes, "dishes");
      }
    }
    if (hasRoom) hasRoom = await keepAll(originals, "originals");
    showKept();
    report({ problem: hasRoom ? null : "photos-full" });
  } catch (error) {
    if (signal.aborted) throw error;
    // A lost connection or too many requests. The next run goes on from here.
  }
}

/**
 * Takes a recipe that has just been deleted out of the copy, without waiting for the next run. Should
 * that fail, the next run does it.
 */
export async function removeFromCopy(id: string): Promise<void> {
  try {
    await changeCopy({ remove: [id] });
  } catch {
    return;
  }
  forgetLoadedCopy();
  tell("changed");
}

/** Shows on the status page what is there, before the first run or without a connection. */
export async function showStoredStatus() {
  try {
    const { recipes, state } = await readCopy();
    if (running || !state) return;
    const photos = canKeepPhotos() ? (await keptPhotos()).size : 0;
    const wanted = new Set(
      recipes.flatMap(({ dishPhoto, originalPhotos }) =>
        [...(dishPhoto ? [dishPhoto] : []), ...originalPhotos].map(
          (photo) => wantedPhoto(photo).key,
        ),
      ),
    );
    report({
      syncedAt: state.syncedAt,
      recipes: {
        kept: recipes.length,
        total: Math.max(status.recipes.total, recipes.length),
      },
      photos: { kept: photos, total: wanted.size },
    });
  } catch {
    report({ problem: "blocked" });
  }
}

/** For a device that has lost its access: forgets every recipe and photograph. */
export async function forgetCopy() {
  running?.stop.abort();
  forgetLoadedCopy();
  status = NOTHING;
  report({});
  tell("ended");
  // What a stopped run was still writing comes before this.
  await running?.done.catch(() => undefined);
  await Promise.allSettled([emptyCopy(), dropAllPhotos()]);
  forgetLoadedCopy();
}
