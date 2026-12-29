"use client";

import type { MissingDishImages } from "@przepisy/shared";
import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { minutesText, photoCountText, recipeCountText } from "@/lib/count-texts";
import { runFailureMessage, useMissingDishImages } from "@/lib/dish-images";
import { OnlineOnlyNote } from "../shell/connection-notice";
import { Button } from "../ui/button";
import { ErrorMessage, LoadingIndicator, ProgressBar } from "../ui/feedback";
import { FieldError } from "../ui/field";
import { ConfirmDialog } from "../ui/modal";

/** How long one image takes, with some reserve. */
const SECONDS_PER_IMAGE = 20;

/** Makes photographs for all recipes that have none. The API goes on when the page is closed. */
export function MissingDishPhotos() {
  const { data, error, isFetching, refetch, start, stop } = useMissingDishImages();
  const [isAsking, setIsAsking] = useState(false);

  if (!data) {
    if (!error) return <LoadingIndicator>Sprawdzam przepisy…</LoadingIndicator>;
    return (
      <ErrorMessage
        title="Nie udało się sprawdzić przepisów."
        action={
          <Button
            variant="secondary"
            icon="retry"
            pending={isFetching}
            onClick={() => void refetch()}
          >
            Spróbuj ponownie
          </Button>
        }
      >
        {errorMessage(error)}
      </ErrorMessage>
    );
  }

  const { missing, run } = data;
  const isWorking = run !== null && run.waiting > 0;
  return (
    <>
      <section
        aria-label="Zdjęcia potraw"
        className="flex flex-col gap-5 rounded-card surface-card p-5"
      >
        {isWorking ? (
          <Progress run={run} isOffline={error !== null} stop={stop} />
        ) : (
          <>
            <div role="status" className="empty:hidden">
              {run && <Result run={run} />}
            </div>
            <p>
              {missing === 0
                ? "Każdy przepis ma już zdjęcie potrawy."
                : `Bez zdjęcia potrawy: ${recipeCountText(missing)}.`}
            </p>
            {missing > 0 && (
              <div>
                <Button
                  icon="generate"
                  onClick={() => {
                    start.reset();
                    setIsAsking(true);
                  }}
                >
                  Wygeneruj brakujące zdjęcia
                </Button>
                <OnlineOnlyNote />
              </div>
            )}
          </>
        )}
      </section>
      <ConfirmDialog
        open={isAsking}
        onClose={() => {
          if (!start.isPending) setIsAsking(false);
        }}
        title={`Wygenerować ${photoCountText(missing)}?`}
        confirmLabel={start.isPending ? "Zaczynam…" : "Wygeneruj"}
        cancelLabel="Anuluj"
        pending={start.isPending}
        error={start.isError ? errorMessage(start.error) : undefined}
        onConfirm={() => start.mutate(undefined, { onSuccess: () => setIsAsking(false) })}
      >
        Każde zdjęcie jest płatne. Potrwa to około{" "}
        {minutesText(Math.ceil((missing * SECONDS_PER_IMAGE) / 60))}. Zdjęcia zapiszą się
        w przepisach same, a każde możesz potem zmienić albo usunąć.
      </ConfirmDialog>
    </>
  );
}

type Run = NonNullable<MissingDishImages["run"]>;

function Progress({
  run: { added, failed, waiting },
  isOffline,
  stop,
}: {
  run: Run;
  isOffline: boolean;
  stop: ReturnType<typeof useMissingDishImages>["stop"];
}) {
  const done = added + failed;
  return (
    <>
      <ProgressBar
        label={`Przygotowuję zdjęcia: gotowe ${done} z ${done + waiting}.`}
        value={done / (done + waiting)}
      />
      <p>
        {isOffline
          ? "Nie ma teraz połączenia. Zdjęcia powstają dalej."
          : "Możesz zamknąć tę stronę. Zdjęcia będą powstawać dalej."}
      </p>
      <div role="alert" className="empty:hidden">
        {stop.isError && <FieldError>{errorMessage(stop.error)}</FieldError>}
      </div>
      {stop.isSuccess ? (
        <p role="status">Kończę jeszcze ostatnie zdjęcie…</p>
      ) : (
        <div>
          <Button
            variant="secondary"
            pending={stop.isPending}
            onClick={() => stop.mutate()}
          >
            {stop.isPending ? "Przerywam…" : "Przerwij"}
          </Button>
        </div>
      )}
    </>
  );
}

function Result({ run: { added, failed, errorCode } }: { run: Run }) {
  if (failed === 0) {
    return added > 0 ? <p>Dodane do przepisów: {photoCountText(added)}.</p> : null;
  }
  return (
    <div className="flex flex-col gap-2">
      {added > 0 && <p>Dodane do przepisów: {photoCountText(added)}.</p>}
      <p>
        Nie udało się: {photoCountText(failed)}. {runFailureMessage(errorCode)}
      </p>
    </div>
  );
}
