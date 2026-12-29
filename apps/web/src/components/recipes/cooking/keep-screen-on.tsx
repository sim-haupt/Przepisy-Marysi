"use client";

import { useState } from "react";
import { useWakeLock } from "@/lib/cooking/wake-lock";
import { RoundButton } from "../../ui/button";
import { Icon } from "../../ui/icon";

const REFUSED =
  "Telefon teraz na to nie pozwala. Zwykle pomaga podłączenie ładowarki albo wyłączenie oszczędzania baterii.";
const UNSUPPORTED =
  "Ta przeglądarka tego nie potrafi. Możesz wydłużyć czas do wygaszenia w ustawieniach telefonu.";

const PROBLEM_ID = "keep-screen-on-problem";

type KeepScreenOn = ReturnType<typeof useKeepScreenOn>;

/** The state of the button, and why it could not be switched on. */
export function useKeepScreenOn() {
  const { state, toggle } = useWakeLock();
  const [wasPressed, setWasPressed] = useState(false);
  return {
    isOn: state === "on",
    problem:
      state === "refused"
        ? REFUSED
        : state === "unsupported" && wasPressed
          ? UNSUPPORTED
          : null,
    onToggle: () => {
      setWasPressed(true);
      if (state !== "unsupported") toggle(state !== "on");
    },
  };
}

/** Filled only while the device really keeps the screen on. */
export function KeepScreenOnButton({ isOn, problem, onToggle }: KeepScreenOn) {
  return (
    <RoundButton
      label="Nie wygaszaj ekranu"
      aria-pressed={isOn}
      aria-describedby={problem ? PROBLEM_ID : undefined}
      onClick={onToggle}
    >
      <Icon name="screen-on" />
    </RoundButton>
  );
}

/** Always on the page, because screen readers miss a region that has just appeared. */
export function KeepScreenOnProblem({ problem }: KeepScreenOn) {
  return (
    <div role="status" className={problem ? undefined : "sr-only"}>
      {problem && (
        <p id={PROBLEM_ID} className="rounded-card surface-card px-5 py-4">
          <span className="font-medium">Nie wygaszaj ekranu.</span> {problem}
        </p>
      )}
    </div>
  );
}
