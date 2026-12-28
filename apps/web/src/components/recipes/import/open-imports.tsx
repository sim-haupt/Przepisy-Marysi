"use client";

import type { Recognition } from "@przepisy/shared";
import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { draftName } from "@/lib/import-review";
import { useConnection } from "@/lib/offline/connection";
import { removeReviewDrafts } from "@/lib/recipe-drafts";
import {
  importPath,
  isReading,
  useCloseRecognition,
  useOpenRecognitions,
} from "@/lib/recognitions";
import { recipeCountText } from "../../labels/label-texts";
import { Button, ButtonLink } from "../../ui/button";
import { FieldError } from "../../ui/field";
import { ConfirmDialog } from "../../ui/modal";

/** Imports that the user has started and not finished. */
export function OpenImports() {
  const { data, error, isFetching, refetch } = useOpenRecognitions();
  const isOnline = useConnection() === "online";
  if (!data) {
    // Without a connection, the page says so already.
    if (!error || !isOnline) return null;
    return (
      <div className="flex flex-wrap items-center gap-x-4">
        <FieldError>Nie wiadomo, czy są tu niedokończone odczyty.</FieldError>
        <Button variant="text" pending={isFetching} onClick={() => void refetch()}>
          Sprawdź ponownie
        </Button>
      </div>
    );
  }
  if (data.length === 0) return null;
  return (
    <section aria-label="Niedokończone odczyty" className="flex flex-col gap-4">
      {data.map((recognition) => (
        <OpenImport key={recognition.id} recognition={recognition} />
      ))}
    </section>
  );
}

function describe(recognition: Recognition): { title: string; name?: string } {
  if (isReading(recognition)) return { title: "Odczytuję przepis…" };
  const [draft, ...others] = recognition.drafts;
  if (!draft) return { title: "Nie udało się odczytać przepisu." };
  if (others.length > 0) {
    return { title: `Znaleziono ${recipeCountText(others.length + 1)}` };
  }
  return { title: "Odczytany przepis czeka na sprawdzenie.", name: draftName(draft) };
}

function OpenImport({ recognition }: { recognition: Recognition }) {
  const [isAsking, setIsAsking] = useState(false);
  const close = useCloseRecognition();
  const { title, name } = describe(recognition);
  return (
    <div
      role="group"
      aria-label={name ?? title}
      className="flex flex-col gap-4 rounded-card surface-card p-5"
    >
      <div>
        <p className="font-medium">{title}</p>
        {name && <p className="mt-1">„{name}”</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <ButtonLink icon="open" href={importPath(recognition.id)}>
          Wróć do odczytu
        </ButtonLink>
        <div className="-mx-3">
          <Button variant="text" onClick={() => setIsAsking(true)}>
            Usuń ten odczyt
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={isAsking}
        onClose={() => setIsAsking(false)}
        title="Usunąć ten odczyt?"
        confirmLabel="Usuń odczyt"
        cancelLabel="Zostaw odczyt"
        destructive
        pending={close.isPending}
        error={close.isError ? errorMessage(close.error) : undefined}
        onConfirm={() =>
          close.mutate(recognition.id, {
            onSuccess: () => removeReviewDrafts(recognition.drafts.map(({ id }) => id)),
          })
        }
      >
        Odczytane przepisy, których jeszcze nie zapisano, znikną. Przepisy w książce
        zostaną.
      </ConfirmDialog>
    </div>
  );
}
