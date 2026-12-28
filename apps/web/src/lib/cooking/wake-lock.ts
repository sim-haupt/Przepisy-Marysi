import { useEffect, useRef, useState } from "react";

/** "on" only while the device has really granted it. */
export type WakeLockState = "unsupported" | "off" | "on" | "refused";

const isSupported = () => typeof navigator !== "undefined" && "wakeLock" in navigator;
const isVisible = () => document.visibilityState === "visible";

/**
 * Asks the device to keep the screen on. The browser takes the permission back whenever the page
 * is hidden, so it is asked for again when the user returns.
 */
export function createWakeLock(onChange: (state: WakeLockState) => void) {
  let isWanted = false;
  let isAsking = false;
  let lock: WakeLockSentinel | null = null;

  function refuse() {
    isWanted = false;
    onChange("refused");
  }

  async function ask() {
    if (!isWanted || isAsking || lock || !isVisible()) return;
    isAsking = true;
    try {
      const granted = await navigator.wakeLock.request("screen");
      if (!isWanted) await granted.release();
      else if (granted.released) {
        if (isVisible()) refuse();
      } else {
        lock = granted;
        onChange("on");
        granted.addEventListener("release", () => {
          if (lock !== granted) return;
          lock = null;
          // A hidden page gets it back later. On a visible one, the device has decided.
          if (isVisible()) refuse();
          else onChange("off");
        });
      }
    } catch {
      // Usually a nearly empty battery or a power saving mode.
      if (isWanted && isVisible()) refuse();
    }
    isAsking = false;
  }

  const askAgain = () => void ask();
  document.addEventListener("visibilitychange", askAgain);

  function release() {
    isWanted = false;
    const held = lock;
    lock = null;
    held?.release().catch(() => undefined);
  }

  return {
    toggle(isOn: boolean) {
      release();
      onChange("off");
      isWanted = isOn;
      void ask();
    },
    end() {
      document.removeEventListener("visibilitychange", askAgain);
      release();
    },
  };
}

/** Keeps the screen on at most while the component is on the page. */
export function useWakeLock() {
  const [state, setState] = useState<WakeLockState>(() =>
    isSupported() ? "off" : "unsupported",
  );
  const wakeLock = useRef<ReturnType<typeof createWakeLock>>(null);
  useEffect(() => {
    wakeLock.current = createWakeLock(setState);
    return () => wakeLock.current?.end();
  }, []);
  return { state, toggle: (isOn: boolean) => wakeLock.current?.toggle(isOn) };
}
