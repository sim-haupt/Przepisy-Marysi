"use client";

import type { Recognition, RecognitionErrorCode } from "@przepisy/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { emptyNewDraft, photosOf } from "@/lib/import-review";
import {
  readDraft,
  readPastedText,
  writeDraft,
  writePastedText,
} from "@/lib/recipe-drafts";
import {
  useCloseRecognition,
  useReplaceDrafts,
  useRetryRecognition,
} from "@/lib/recognitions";
import { Button } from "../../ui/button";
import { ErrorMessage } from "../../ui/feedback";
import { FieldError } from "../../ui/field";
import { PageHeading } from "../../ui/headings";
import { ReadingColumn } from "../../ui/page";
import { emptyDraft } from "../form/new-recipe";
import { Remarks } from "./review-intro";

/** Another photograph would not help here. */
const SERVICE_ERRORS: ReadonlySet<RecognitionErrorCode> = new Set([
  "SERVICE_UNAVAILABLE",
  "TIMED_OUT",
  "RESULT_LOST",
  "NOT_CONFIGURED",
  "QUOTA_EXHAUSTED",
  "INTERRUPTED",
  "INTERNAL_ERROR",
]);

/** Gives the material back to the page where it was added. False when it cannot be stored. */
function giveBack(recognition: Recognition): boolean {
  if (recognition.text !== null) {
    const waiting = readPastedText();
    if (waiting.includes(recognition.text)) return true;
    return writePastedText([recognition.text, waiting].filter(Boolean).join("\n\n"));
  }
  const draft = readDraft("photos") ?? emptyDraft();
  const known = new Set(draft.form.originalPhotos.map(({ photo }) => photo?.id));
  const back = photosOf(recognition, recognition.photoIds)
    .filter(({ id }) => !known.has(id))
    .map((photo) => ({ id: photo.id, photo }));
  const originalPhotos = [...back, ...draft.form.originalPhotos];
  return writeDraft("photos", { ...draft, form: { ...draft.form, originalPhotos } });
}

/** The reading has failed or has found no recipe. Nothing that was added gets lost. */
export function NothingRead({ recognition }: { recognition: Recognition }) {
  const router = useRouter();
  const retry = useRetryRecognition();
  const close = useCloseRecognition();
  const type = useReplaceDrafts(recognition.id);
  /** Kept for a second attempt, so that it cannot add a second recipe. */
  const [typed] = useState(() => emptyNewDraft(recognition));
  const [cannotStore, setCannotStore] = useState(false);

  const { errorCode, status, warnings } = recognition;
  const hasFailed = status === "FAILED";
  const isPhoto = recognition.text === null;
  const isService = errorCode !== null && SERVICE_ERRORS.has(errorCode);
  const error = retry.error ?? close.error ?? type.error;
  const isBusy = retry.isPending || close.isPending || type.isPending;

  function handleChange() {
    if (isBusy) return;
    if (!giveBack(recognition)) return setCannotStore(true);
    close.mutate(recognition.id, {
      onSuccess: () => router.replace(isPhoto ? "/dodaj/zdjecia" : "/dodaj/tekst"),
    });
  }

  return (
    <ReadingColumn>
      <PageHeading>Odczytywanie przepisu</PageHeading>
      <div className="mt-6 flex flex-col gap-6">
        <ErrorMessage title="Nie udało się odczytać przepisu.">
          {isService
            ? `Odczytywanie jest teraz niedostępne. Spróbuj później lub wpisz przepis ręcznie. ${isPhoto ? "Zdjęcia są zachowane." : "Tekst jest zachowany."}`
            : isPhoto
              ? "Spróbuj zrobić wyraźniejsze zdjęcie lub wpisz przepis ręcznie."
              : "Sprawdź, czy wklejony tekst to przepis, lub wpisz przepis ręcznie."}
        </ErrorMessage>
        {warnings.length > 0 && <Remarks remarks={warnings} />}
        <div className="flex flex-col gap-3">
          {hasFailed && (
            <Button
              variant={isService ? "primary" : "secondary"}
              icon="retry"
              pending={retry.isPending}
              onClick={() => !isBusy && retry.mutate(recognition.id)}
            >
              Spróbuj ponownie
            </Button>
          )}
          <Button
            variant={isService ? "secondary" : "primary"}
            icon={isPhoto ? "camera" : "paste"}
            pending={close.isPending}
            onClick={handleChange}
          >
            {isPhoto ? "Zmień zdjęcia" : "Popraw tekst"}
          </Button>
          <Button
            variant="secondary"
            icon="write"
            pending={type.isPending}
            onClick={() =>
              !isBusy && type.mutate({ replaces: [], settled: [], drafts: [typed] })
            }
          >
            Wpisz przepis ręcznie
          </Button>
        </div>
        <div role="alert" className="empty:hidden">
          {(cannotStore || error) && (
            <FieldError>
              {cannotStore
                ? "Na tym urządzeniu brakuje miejsca. Wpisz przepis ręcznie."
                : errorMessage(error)}
            </FieldError>
          )}
        </div>
      </div>
    </ReadingColumn>
  );
}
