"use client";

import type { Recognition } from "@przepisy/shared";
import { errorMessage } from "@/lib/api/error-messages";
import { useRetryRecognition } from "@/lib/recognitions";
import { Button } from "../../ui/button";
import { LoadingIndicator } from "../../ui/feedback";
import { FieldError } from "../../ui/field";
import { PageHeading } from "../../ui/headings";
import { ReadingColumn } from "../../ui/page";

/** Nobody knows how long it takes, so there is no percentage. */
export function ReadingState({
  recognition,
  error,
}: {
  recognition: Recognition;
  /** The last question about the state has failed. */
  error: Error | null;
}) {
  const retry = useRetryRecognition();
  const isWaiting = recognition.status === "RETRYABLE";
  return (
    <ReadingColumn>
      <PageHeading>Odczytuję przepis…</PageHeading>
      <div className="mt-6 flex flex-col items-start gap-6">
        <LoadingIndicator>To może chwilę potrwać.</LoadingIndicator>
        <p>
          Nie musisz tu czekać. Do tego przepisu wrócisz, gdy wybierzesz „Dodaj przepis”.
        </p>
        <div role="status" className="flex flex-col gap-4 empty:hidden">
          {isWaiting && (
            <p>
              Na razie się nie udało. Za chwilę spróbuję jeszcze raz.{" "}
              {recognition.text === null ? "Zdjęcia są" : "Tekst jest"} bezpiecznie
              zachowan{recognition.text === null ? "e" : "y"}.
            </p>
          )}
          {error && (
            <p>
              Nie ma teraz połączenia. Przepis odczytuje się dalej, a wynik pokaże się,
              gdy połączenie wróci.
            </p>
          )}
        </div>
        {isWaiting && (
          <Button
            variant="secondary"
            icon="retry"
            pending={retry.isPending}
            onClick={() => retry.mutate(recognition.id)}
          >
            Spróbuj teraz
          </Button>
        )}
        <div role="alert" className="empty:hidden">
          {retry.isError && <FieldError>{errorMessage(retry.error)}</FieldError>}
        </div>
      </div>
    </ReadingColumn>
  );
}
