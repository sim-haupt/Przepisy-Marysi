"use client";

import { type ReactNode, useState } from "react";
import type { RecipeDraft, WaitingProblem } from "@/lib/recipe-drafts";
import { ConfirmDialog } from "../../ui/modal";
import { Button } from "../../ui/button";

const PROBLEMS: Record<WaitingProblem, string> = {
  similar:
    "W książce jest już podobny przepis. Otwórz swój i zdecyduj, czy zapisać go mimo to.",
  changed:
    "Ten przepis zmienił się w książce w międzyczasie. Otwórz swoją wersję i zdecyduj, którą zostawić.",
  deleted:
    "Ten przepis został w międzyczasie usunięty z książki. Otwórz swoją wersję i zdecyduj, czy zapisać ją jako nowy przepis.",
  refused: "Nie udało się zapisać go w książce. Otwórz go, sprawdź i zapisz jeszcze raz.",
};

type UnfinishedRecipeProps = {
  /** The name typed so far. Can be empty. */
  name: string;
  /** An edit of a saved recipe, and not a new one. */
  isEdit?: boolean;
  /** Set when the user has saved it and only the connection is missing. */
  waiting?: RecipeDraft["waiting"];
  /** The way back to the form. */
  resume: ReactNode;
  onDiscard: () => void;
};

/** Offers to continue with what was typed and not saved. */
export function UnfinishedRecipe({
  name,
  isEdit = false,
  waiting,
  resume,
  onDiscard,
}: UnfinishedRecipeProps) {
  const [isAsking, setIsAsking] = useState(false);
  const discard = isEdit
    ? "Odrzuć zmiany"
    : waiting
      ? "Usuń ten przepis"
      : "Usuń niedokończony przepis";

  return (
    <section
      aria-label={
        waiting ? "Przepis zapisany na tym urządzeniu" : "Niedokończony przepis"
      }
      className="flex flex-col gap-4 rounded-card surface-card p-5"
    >
      <div>
        <p className="font-medium">
          {waiting
            ? "Zapisano na tym urządzeniu"
            : "Masz niedokończony przepis. Chcesz do niego wrócić?"}
        </p>
        {name.trim() && <p className="mt-1">„{name.trim()}”</p>}
        {waiting && (
          <p className="mt-1 text-ink-secondary">
            {waiting.problem
              ? PROBLEMS[waiting.problem]
              : isEdit
                ? "Zmian nie ma jeszcze w książce. Zapiszą się same, gdy wróci internet."
                : "Tego przepisu nie ma jeszcze w książce. Zapisze się sam, gdy wróci internet."}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {resume}
        <div className="-mx-3">
          <Button variant="text" onClick={() => setIsAsking(true)}>
            {discard}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={isAsking}
        onClose={() => setIsAsking(false)}
        title={
          isEdit
            ? "Odrzucić zmiany?"
            : waiting
              ? "Usunąć ten przepis?"
              : "Usunąć niedokończony przepis?"
        }
        confirmLabel={discard}
        cancelLabel={isEdit ? "Zostaw zmiany" : "Zostaw przepis"}
        destructive
        onConfirm={() => {
          setIsAsking(false);
          onDiscard();
        }}
      >
        {isEdit
          ? "Niezapisane zmiany znikną. Przepis w książce zostanie taki, jaki jest."
          : "Tego, co jest już wpisane, nie da się potem odzyskać. Przepisy w książce zostaną."}
      </ConfirmDialog>
    </section>
  );
}
