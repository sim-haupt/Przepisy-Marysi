"use client";

import { useWakeLock, type WakeLockState } from "@/lib/cooking/wake-lock";
import { Switch } from "../../ui/choice";

const EXPLANATIONS: Partial<Record<WakeLockState, string>> = {
  refused:
    "Telefon teraz na to nie pozwala. Zwykle pomaga podłączenie ładowarki albo wyłączenie oszczędzania baterii.",
  unsupported:
    "Ta przeglądarka tego nie potrafi. Możesz wydłużyć czas do wygaszenia w ustawieniach telefonu.",
};

/** The switch is on only while the device really keeps the screen on. */
export function KeepScreenOn() {
  const { state, toggle } = useWakeLock();
  return (
    <div className="rounded-card surface-default px-2">
      <Switch
        label="Nie wygaszaj ekranu"
        description={EXPLANATIONS[state]}
        disabled={state === "unsupported"}
        checked={state === "on"}
        onChange={(event) => toggle(event.target.checked)}
      />
      <span role="status" className="sr-only">
        {state === "refused" && EXPLANATIONS.refused}
      </span>
    </div>
  );
}
