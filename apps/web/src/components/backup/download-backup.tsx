"use client";

import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { BACKUP_ADDRESS, useBackupSummary } from "@/lib/backup";
import { fileSizeText, photoCountText, recipeCountText } from "@/lib/count-texts";
import { OnlineOnlyNote } from "../shell/connection-notice";
import { Button } from "../ui/button";
import { Detail, Details } from "../ui/details";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { Icon } from "../ui/icon";

/** Saves the whole cookbook as one file on this device. */
export function DownloadBackup() {
  const { data: summary, error, isFetching, refetch } = useBackupSummary();
  const [hasStarted, setHasStarted] = useState(false);

  async function handleDownload() {
    // A failed download would only leave a broken file. So whatever can be wrong is noticed here.
    const { data, isError } = await refetch();
    if (isError || !data) return;
    const link = document.createElement("a");
    link.href = BACKUP_ADDRESS;
    link.download = "";
    link.click();
    setHasStarted(true);
  }

  if (error) {
    return (
      <ErrorMessage
        title="Nie udało się przygotować kopii."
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
  if (!summary) return <LoadingIndicator>Sprawdzam książkę…</LoadingIndicator>;
  const { recipes, trashedRecipes, photographs, missingPhotographs, byteSize } = summary;
  return (
    <section
      aria-label="Pobieranie kopii"
      className="flex flex-col gap-5 rounded-card surface-card p-5"
    >
      <Details>
        <Detail label="Przepisy" value={recipeCountText(recipes)} />
        {trashedRecipes > 0 && (
          <Detail label="W tym w koszu" value={recipeCountText(trashedRecipes)} />
        )}
        <Detail label="Zdjęcia" value={photoCountText(photographs)} />
        <Detail label="Wielkość pliku" value={fileSizeText(byteSize)} />
      </Details>
      {missingPhotographs > 0 && (
        <p className="flex items-start gap-3">
          <span className="mt-0.5 text-danger">
            <Icon name="warning" />
          </span>
          <span className="min-w-0">
            Nie ma plików części zdjęć, więc nie będzie ich w kopii. Brakuje:{" "}
            {photoCountText(missingPhotographs)}. Przywrócenie starszej kopii może je
            odzyskać.
          </span>
        </p>
      )}
      <div>
        <Button
          icon="download"
          pending={isFetching}
          onClick={() => void handleDownload()}
        >
          Pobierz kopię wszystkich przepisów
        </Button>
        <OnlineOnlyNote />
      </div>
      <div role="status" className="empty:hidden">
        {hasStarted && (
          <p>
            Pobieranie się zaczęło. Poczekaj, aż przeglądarka pokaże, że plik jest gotowy.
            Potem przenieś go w bezpieczne miejsce, na przykład na komputer albo pendrive.
          </p>
        )}
      </div>
    </section>
  );
}
