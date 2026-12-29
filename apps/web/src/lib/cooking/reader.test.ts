import type { RecipeDetails } from "@przepisy/shared";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  goToStep,
  pauseReading,
  type ReadingScope,
  resumeReading,
  spokenStepId,
  startReading,
  stopReading,
  useReading,
  watchVoices,
} from "./reader";

type Voice = { lang: string; localService: boolean; default: boolean; name: string };

class FakeUtterance {
  voice: Voice | null = null;
  lang = "";
  rate = 1;
  onstart?: () => void;
  onend?: () => void;
  onerror?: () => void;
  constructor(readonly text: string) {}
}

class FakeSynthesis extends EventTarget {
  speaking = false;
  pending = false;
  isSilent = false;
  voices: Voice[] = [];
  said: FakeUtterance[] = [];
  getVoices = () => this.voices;
  speak(utterance: FakeUtterance) {
    this.said.push(utterance);
    if (this.isSilent) return;
    this.speaking = true;
    utterance.onstart?.();
  }
  cancel() {
    const wasSpeaking = this.speaking;
    this.speaking = false;
    if (wasSpeaking) this.said.at(-1)!.onerror?.();
  }
  end() {
    this.speaking = false;
    act(() => this.said.at(-1)!.onend?.());
  }
  get last() {
    return this.said.at(-1)!.text;
  }
}

const POLISH = { lang: "pl-PL", localService: true, default: false, name: "Zosia" };
let synthesis: FakeSynthesis;

beforeEach(() => {
  vi.useFakeTimers();
  synthesis = new FakeSynthesis();
  synthesis.voices = [{ ...POLISH, lang: "en-US" }, POLISH];
  vi.stubGlobal("speechSynthesis", synthesis);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
});
afterEach(() => {
  act(stopReading);
  vi.useRealTimers();
});

const recipe = {
  id: "r",
  name: "Sernik",
  ingredientGroups: [
    { id: "g", name: "Masa", ingredients: [{ id: "i", text: "1/2 kg twarogu" }] },
  ],
  steps: [
    { id: "s1", text: "Utrzyj ser. Dodaj jajka." },
    { id: "s2", text: "Piecz w 180°C." },
  ],
  tips: ["Studź powoli."],
  personalNotes: null,
} as unknown as RecipeDetails;

function start(scope: ReadingScope, step?: number) {
  const { result } = renderHook(() => useReading());
  act(() => startReading(recipe, scope, step));
  return result;
}
const later = () => act(() => void vi.advanceTimersByTime(200));

it("reads the whole recipe in natural Polish, and is gone at the end", () => {
  const reading = start("all");
  const marked: (string | undefined)[] = [];
  while (reading.current) {
    marked.push(spokenStepId(reading.current));
    synthesis.end();
  }
  expect(synthesis.said.map(({ text }) => text)).toEqual([
    "Sernik",
    "Składniki.",
    "Masa.",
    "pół kilograma twarogu",
    "Krok 1.",
    "Utrzyj ser.",
    "Dodaj jajka.",
    "Krok 2.",
    "Piecz w 180 stopni Celsjusza.",
    "Wskazówki.",
    "Studź powoli.",
  ]);
  expect(marked.filter(Boolean)).toEqual(["s1", "s1", "s1", "s2", "s2"]);
  expect(synthesis.said.every(({ voice }) => voice === POLISH)).toBe(true);
  expect(synthesis.said.every(({ rate }) => rate === 0.75)).toBe(true);
});

it("goes on with the same sentence after a pause", () => {
  const reading = start("steps");
  synthesis.end();
  expect(synthesis.last).toBe("Utrzyj ser.");
  act(pauseReading);
  expect(reading.current?.status).toBe("paused");
  expect(synthesis.speaking).toBe(false);
  act(resumeReading);
  expect(synthesis.last).toBe("Utrzyj ser.");
  expect(synthesis.said).toHaveLength(3);
  expect(reading.current?.status).toBe("reading");
});

it("goes to the next and the previous step", () => {
  const reading = start("all");
  act(() => goToStep(-1));
  expect(synthesis.said, "there is no step before the ingredients").toHaveLength(1);
  act(() => goToStep(1));
  later();
  expect(synthesis.last).toBe("Krok 1.");
  act(() => goToStep(1));
  later();
  expect(spokenStepId(reading.current)).toBe("s2");
  act(() => goToStep(1));
  expect(spokenStepId(reading.current)).toBe("s2");
  act(() => goToStep(-1));
  later();
  expect(spokenStepId(reading.current)).toBe("s1");
  expect(reading.current?.status).toBe("reading");
});

it("a single step waits for the next press", () => {
  const reading = start("step", 1);
  synthesis.end();
  synthesis.end();
  expect(reading.current?.status).toBe("finished");
  act(resumeReading);
  expect(synthesis.last).toBe("Krok 2.");
});

it("never claims to read while the device is silent", () => {
  synthesis.isSilent = true;
  const reading = start("ingredients");
  act(() => void vi.advanceTimersByTime(10_000));
  expect(reading.current?.status).toBe("failed");
  synthesis.isSilent = false;
  act(resumeReading);
  expect(reading.current?.status).toBe("reading");
  // The screen was locked, and the voice stopped without a word.
  synthesis.speaking = false;
  act(() => void vi.advanceTimersByTime(10_000));
  expect(reading.current?.status).toBe("paused");
});

it("waits for the voices, and no other language takes the place of Polish", () => {
  synthesis.voices = [];
  const states: string[] = [];
  const stop = watchVoices((state) => states.push(state));
  expect(states).toEqual(["searching"]);
  synthesis.voices = [{ ...POLISH, lang: "en-US" }];
  synthesis.dispatchEvent(new Event("voiceschanged"));
  vi.advanceTimersByTime(3_000);
  expect(states.at(-1)).toBe("missing");
  synthesis.voices = [{ ...POLISH, lang: "pl_PL" }];
  synthesis.dispatchEvent(new Event("voiceschanged"));
  expect(states.at(-1)).toBe("found");
  stop();
  vi.stubGlobal("speechSynthesis", undefined);
  watchVoices((state) => states.push(state));
  expect(states.at(-1)).toBe("unsupported");
});
