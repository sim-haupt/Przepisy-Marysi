import type { RecipeDetails } from "@przepisy/shared";
import { useSyncExternalStore } from "react";
import { toPhrases } from "./spoken-polish";

/*
 * Reads a recipe aloud with a voice of the device. One reading at a time, for the whole app.
 *
 * Pausing stops the voice and remembers the sentence, and going on starts this sentence again. The
 * pause of the browsers themselves does not work on Android.
 */

export type ReadingScope = "all" | "ingredients" | "steps" | "step";

type Part = {
  /** Shown while it is read: "Składniki", "Krok 2 z 7". */
  title: string;
  stepId?: string;
  phrases: string[];
};

export type Reading = {
  recipeId: string;
  scope: ReadingScope;
  parts: Part[];
  part: number;
  phrase: number;
  /** "finished" exists only for single steps, which wait for the next one. */
  status: "reading" | "paused" | "finished" | "failed";
};

/** How the voice of a device sounds best to someone who is cooking at the same time. */
const RATE = 0.9;
const CHECK_EVERY_MS = 1_000;
/** A device that is still silent after this will not start any more. */
const SILENT_CHECKS = 6;
/** Some browsers lose a sentence that follows at once after another one was cut off. */
const AFTER_CUT_MS = 100;

const listeners = new Set<() => void>();
let reading: Reading | null = null;
let voice: SpeechSynthesisVoice | undefined;
/** Kept, because Chrome forgets the end of a sentence that nobody refers to. */
let spoken: SpeechSynthesisUtterance | undefined;
let watch: ReturnType<typeof setInterval> | undefined;
let next: ReturnType<typeof setTimeout> | undefined;

const isStep = (part: Part | undefined) => part?.stepId !== undefined;

export const isReadingSupported = () =>
  typeof speechSynthesis !== "undefined" &&
  typeof SpeechSynthesisUtterance !== "undefined";

/** A voice on the device itself comes first: it works offline, and no text leaves the device. */
export function findPolishVoice(): SpeechSynthesisVoice | undefined {
  if (!isReadingSupported()) return undefined;
  const voices = speechSynthesis
    .getVoices()
    .filter(({ lang }) => /^pl\b|^pl_/i.test(lang));
  return (
    voices.find(({ localService, default: isDefault }) => localService && isDefault) ??
    voices.find(({ localService }) => localService) ??
    voices[0]
  );
}

function partsOf(recipe: RecipeDetails, scope: ReadingScope): Part[] {
  const part = (title: string, lines: string[], stepId?: string): Part => ({
    title,
    stepId,
    phrases: lines.flatMap(toPhrases),
  });
  const ingredients = part("Składniki", [
    "Składniki.",
    ...recipe.ingredientGroups.flatMap(({ name, ingredients }) => [
      ...(name ? [`${name}.`] : []),
      ...ingredients.map(({ text }) => text),
    ]),
  ]);
  const steps = recipe.steps.map(({ id, text }, index) =>
    part(`Krok ${index + 1} z ${recipe.steps.length}`, [`Krok ${index + 1}.`, text], id),
  );
  if (scope === "ingredients") return [ingredients];
  if (scope !== "all") return steps;
  return [
    part("Nazwa przepisu", [recipe.name]),
    ingredients,
    ...steps,
    ...(recipe.tips.length > 0
      ? [part("Wskazówki", ["Wskazówki.", ...recipe.tips])]
      : []),
    ...(recipe.personalNotes
      ? [part("Moje notatki", ["Moje notatki.", recipe.personalNotes])]
      : []),
  ];
}

function show(changed: Reading | null) {
  reading = changed;
  listeners.forEach((listener) => listener());
}

/** Returns whether something was being said. */
function silence(): boolean {
  clearInterval(watch);
  clearTimeout(next);
  // Its events must not move the reading any more.
  spoken = undefined;
  if (!isReadingSupported()) return false;
  const wasSpeaking = speechSynthesis.speaking || speechSynthesis.pending;
  speechSynthesis.cancel();
  return wasSpeaking;
}

/** Reads from the current place, whatever was being said before. */
function readFromHere() {
  // The first sentence must follow the press directly, or a phone stays silent.
  if (silence()) next = setTimeout(speak, AFTER_CUT_MS);
  else speak();
}

function speak() {
  clearInterval(watch);
  if (!reading) return;
  const phrase = reading.parts[reading.part]?.phrases[reading.phrase];
  if (phrase === undefined) return finishPart();
  const utterance = new SpeechSynthesisUtterance(phrase);
  spoken = utterance;
  utterance.lang = voice?.lang ?? "pl-PL";
  utterance.voice = voice ?? null;
  utterance.rate = RATE;
  let hasStarted = false;
  utterance.onstart = () => {
    hasStarted = true;
  };
  utterance.onend = () => {
    if (spoken !== utterance || !reading) return;
    show({ ...reading, phrase: reading.phrase + 1 });
    speak();
  };
  utterance.onerror = () => {
    if (spoken === utterance) interrupt(hasStarted ? "paused" : "failed");
  };
  speechSynthesis.speak(utterance);

  // Some devices stop without a word, for example when the screen is locked.
  let silentChecks = 0;
  watch = setInterval(() => {
    const isAlive = hasStarted
      ? speechSynthesis.speaking || speechSynthesis.pending
      : false;
    silentChecks = isAlive ? 0 : silentChecks + 1;
    if (silentChecks >= SILENT_CHECKS) interrupt(hasStarted ? "paused" : "failed");
  }, CHECK_EVERY_MS);
}

function interrupt(status: "paused" | "failed") {
  silence();
  if (reading) show({ ...reading, status });
}

function finishPart() {
  if (!reading) return;
  if (reading.scope === "step") {
    show({ ...reading, phrase: 0, status: "finished" });
  } else if (reading.part + 1 < reading.parts.length) {
    show({ ...reading, part: reading.part + 1, phrase: 0 });
    speak();
  } else stopReading();
}

/** Call it while handling a press, because a phone speaks only then. */
export function startReading(recipe: RecipeDetails, scope: ReadingScope, step = 0) {
  voice = findPolishVoice();
  const parts = partsOf(recipe, scope);
  show({
    recipeId: recipe.id,
    scope,
    parts,
    part: scope === "step" ? step : 0,
    phrase: 0,
    // Without a Polish voice, another one would read nonsense.
    status: voice ? "reading" : "failed",
  });
  if (voice) readFromHere();
}

export function pauseReading() {
  if (reading?.status === "reading") interrupt("paused");
}

/** Goes on after a pause, and reads a single step again after its end. */
export function resumeReading() {
  if (!reading) return;
  show({ ...reading, status: "reading" });
  readFromHere();
}

export function stopReading() {
  silence();
  if (reading) show(null);
}

/** The nearest step in one direction, or undefined at the first and the last. */
export function neighbourStep(
  { parts, part }: Reading,
  direction: 1 | -1,
): number | undefined {
  for (let index = part + direction; index in parts; index += direction)
    if (isStep(parts[index])) return index;
  return undefined;
}

export function goToStep(direction: 1 | -1) {
  if (!reading) return;
  const part = neighbourStep(reading, direction);
  if (part === undefined) return;
  show({ ...reading, part, phrase: 0, status: "reading" });
  readFromHere();
}

export const useReading = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => reading,
    () => null,
  );

/** The step that is being read, to mark it on the page. */
export const spokenStepId = (reading: Reading | null) =>
  reading && reading.status !== "failed"
    ? reading.parts[reading.part]?.stepId
    : undefined;

export type VoiceState = "searching" | "found" | "missing" | "unsupported";

const SEARCH_FOR_MS = 2_500;

/** Looks for a Polish voice. Browsers load their list of voices only when somebody asks. */
export function watchVoices(onChange: (state: VoiceState) => void) {
  if (!isReadingSupported()) {
    onChange("unsupported");
    return () => undefined;
  }
  const check = (otherwise: VoiceState) =>
    onChange(findPolishVoice() ? "found" : otherwise);
  let isOver = false;
  const changed = () => check(isOver ? "missing" : "searching");
  const timeout = setTimeout(() => {
    isOver = true;
    check("missing");
  }, SEARCH_FOR_MS);
  changed();
  // Older versions of Safari do not have the event.
  speechSynthesis.addEventListener?.("voiceschanged", changed);
  return () => {
    clearTimeout(timeout);
    speechSynthesis.removeEventListener?.("voiceschanged", changed);
  };
}
