import { useSyncExternalStore } from "react";

/*
 * The sound of a timer, made by the browser, so that nothing has to be loaded. Browsers allow
 * sound only after a press on the page. A press on "Uruchom minutnik" is enough, but after a reload
 * the page has to wait for the next one.
 */

/** "waiting" means that the next press on the page allows the sound. */
export type SoundState = "ready" | "waiting" | "unsupported";

const BEEP_EVERY_MS = 1_600;
/** Longer would only annoy. The message that the time is up stays. */
const RING_FOR_MS = 60_000;

const listeners = new Set<() => void>();
let context: AudioContext | undefined;
let ringing:
  | { beep: ReturnType<typeof setInterval>; end: ReturnType<typeof setTimeout> }
  | undefined;

const isSupported = () => typeof AudioContext !== "undefined";

/** Call it while handling a press. */
export function allowSound() {
  if (!isSupported()) return;
  if (!context || context.state === "closed") {
    try {
      context = new AudioContext();
    } catch {
      return;
    }
    context.onstatechange = () => listeners.forEach((listener) => listener());
  }
  if (context.state !== "running") context.resume().catch(() => undefined);
}

/** Without timers, the browser does not have to keep the sound ready. */
export function releaseSound() {
  stopAlarm();
  if (context && context.state !== "closed") context.close().catch(() => undefined);
  context = undefined;
}

/** Tells an iPhone that this sound matters, so that it also plays while the phone is muted. */
function mark(type: "playback" | "auto") {
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = type;
}

function beep() {
  // A phone call or a locked screen can have stopped it.
  if (context?.state !== "running") return allowSound();
  for (const [index, frequency] of [880, 880, 1175].entries()) {
    const start = context.currentTime + index * 0.28;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.frequency.value = frequency;
    // Without a soft start and end, every tone clicks.
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(0.6, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + 0.24);
  }
}

export function startAlarm() {
  stopAlarm();
  if (!isSupported()) return;
  mark("playback");
  beep();
  ringing = {
    beep: setInterval(beep, BEEP_EVERY_MS),
    end: setTimeout(stopAlarm, RING_FOR_MS),
  };
}

export function stopAlarm() {
  if (!ringing) return;
  clearInterval(ringing.beep);
  clearTimeout(ringing.end);
  ringing = undefined;
  mark("auto");
}

function read(): SoundState {
  if (!isSupported()) return "unsupported";
  return context?.state === "running" ? "ready" : "waiting";
}

export const useSoundState = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    (): SoundState => "waiting",
  );
