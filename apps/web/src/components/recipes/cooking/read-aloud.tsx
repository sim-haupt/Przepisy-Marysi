"use client";

import type { RecipeDetails } from "@przepisy/shared";
import { useEffect, useState } from "react";
import {
  type ReadingScope,
  startReading,
  stopReading,
  type VoiceState,
  watchVoices,
} from "@/lib/cooking/reader";
import { Button } from "../../ui/button";
import { ChipList, TabChip } from "../../ui/chips";
import { RadioGroup } from "../../ui/choice";
import { LoadingIndicator } from "../../ui/feedback";
import { BottomSheet } from "../../ui/modal";

const WITHOUT_STEPS: ReadingScope[] = ["all", "ingredients"];

const SCOPES: { value: ReadingScope; label: string }[] = [
  { value: "all", label: "Cały przepis" },
  { value: "ingredients", label: "Składniki" },
  { value: "steps", label: "Sposób przygotowania" },
  { value: "step", label: "Jeden krok" },
];

/** What to read, and "Odtwórz". The controls appear above the navigation afterwards. */
export function ReadAloudSheet({
  recipe,
  open,
  onClose,
}: {
  recipe: RecipeDetails;
  open: boolean;
  onClose: () => void;
}) {
  const [chosenScope, setScope] = useState<ReadingScope>("all");
  const [step, setStep] = useState(0);
  const [voices, setVoices] = useState<VoiceState>("searching");

  const scopes = SCOPES.filter(
    ({ value }) => recipe.steps.length > 0 || WITHOUT_STEPS.includes(value),
  );
  // The steps can disappear when the recipe is changed on another device.
  const scope = scopes.some(({ value }) => value === chosenScope) ? chosenScope : "all";

  useEffect(() => (open ? watchVoices(setVoices) : undefined), [open]);
  // Leaving the recipe also ends its reading.
  useEffect(() => stopReading, [recipe.id]);

  function play() {
    startReading(recipe, scope, Math.min(step, recipe.steps.length - 1));
    onClose();
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Czytaj na głos">
      {voices === "searching" && (
        <LoadingIndicator>Szukam polskiego głosu…</LoadingIndicator>
      )}
      {(voices === "missing" || voices === "unsupported") && <NoVoice state={voices} />}
      {voices === "found" && (
        <>
          <RadioGroup
            legend="Co przeczytać?"
            options={scopes}
            value={scope}
            onChange={setScope}
          />
          {scope === "step" && (
            <ChipList label="Który krok?">
              {recipe.steps.map(({ id }, index) => (
                <TabChip
                  key={id}
                  selected={index === step}
                  onToggle={() => setStep(index)}
                >
                  Krok {index + 1}
                </TabChip>
              ))}
            </ChipList>
          )}
          <Button icon="play" fullWidth onClick={play}>
            Odtwórz
          </Button>
        </>
      )}
    </BottomSheet>
  );
}

function NoVoice({ state }: { state: "missing" | "unsupported" }) {
  if (state === "unsupported")
    return (
      <p role="status">
        Ta przeglądarka nie potrafi czytać na głos. Spróbuj otworzyć książkę w
        przeglądarce Chrome albo Safari.
      </p>
    );
  return (
    <div role="status" className="flex flex-col gap-3">
      <p>Na tym urządzeniu nie ma polskiego głosu, więc nie mogę przeczytać przepisu.</p>
      <p>
        Głos można dodać za darmo w ustawieniach telefonu. Na iPhonie: Dostępność, potem
        Treść mówiona i Głosy. Na telefonie z Androidem: wyszukaj w ustawieniach „Zamiana
        tekstu na mowę”. Potem otwórz książkę ponownie.
      </p>
    </div>
  );
}
