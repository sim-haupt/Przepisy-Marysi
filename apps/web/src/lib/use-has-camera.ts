import { useSyncExternalStore } from "react";

const TOUCH = "(any-pointer: coarse)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(TOUCH);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Tells whether "Zrób zdjęcie" can open a camera. Browsers do not say so, but those on
 * devices with a touch screen do it, and others would only open a window with files.
 */
export const useHasCamera = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(TOUCH).matches,
    () => false,
  );
