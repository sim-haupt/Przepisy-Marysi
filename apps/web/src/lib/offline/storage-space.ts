/*
 * How much room there is on the device. Browsers give a site a part of the free space, tell only
 * roughly how much it is, and may refuse earlier. So these numbers decide what to begin, and a
 * refused write is expected at any time.
 */

const MEGABYTE = 1024 * 1024;

/** Room that stays free for the texts of recipes, which matter most. */
const RESERVE = { dishes: 30 * MEGABYTE, originals: 150 * MEGABYTE };
/** The part of what the browser allows that may be used before originals are left out. */
const ORIGINALS_SHARE = 0.5;

/** Whether there is room for more photographs of this kind. Unknown counts as yes. */
export async function hasRoomFor(kind: "dishes" | "originals"): Promise<boolean> {
  // Missing in older browsers and without HTTPS.
  const estimate = await (navigator.storage as StorageManager | undefined)?.estimate?.();
  if (estimate?.quota === undefined || estimate.usage === undefined) return true;
  const { quota, usage } = estimate;
  if (quota - usage < RESERVE[kind]) return false;
  return kind === "dishes" || usage < quota * ORIGINALS_SHARE;
}

/** Browsers name it differently, also when it ends a transaction. */
export function isStorageFull(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED")
  );
}

/**
 * Asks the browser not to empty the storage of this site when space runs out. Firefox would show
 * a question that nobody here understands, so it is not asked there.
 */
export async function protectStorage() {
  if (/firefox/i.test(navigator.userAgent)) return;
  try {
    await (navigator.storage as StorageManager | undefined)?.persist?.();
  } catch {
    // The copy works without it, only with less protection.
  }
}
