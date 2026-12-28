"use client";

import { useConnection } from "@/lib/offline/connection";
import { updateCopyNow } from "@/lib/offline/keep-up";
import { type SyncStatus, useSyncStatus } from "@/lib/offline/synchronize";
import { KeptRecipes } from "./recipes/form/new-recipe";
import { OnlineOnlyNote } from "./shell/connection-notice";
import { Button } from "./ui/button";
import { ProgressBar } from "./ui/feedback";

const PROBLEMS: Record<NonNullable<SyncStatus["problem"]>, string> = {
  full: "Na tym urządzeniu brakuje miejsca, więc nie ma tu wszystkich przepisów. Zwolnij trochę miejsca, na przykład usuń niepotrzebne filmy.",
  "photos-full":
    "Na tym urządzeniu brakuje miejsca na wszystkie zdjęcia. Same przepisy są zapisane.",
  blocked:
    "Ta przeglądarka nie pozwala zapisać przepisów na urządzeniu. Z internetem książka działa jak zwykle.",
  failed: "Nie udało się teraz sprawdzić przepisów. Książka spróbuje ponownie sama.",
};

/** One sentence that says whether the user can rely on this device. */
export function describeStatus({ isRunning, syncedAt, recipes, problem }: SyncStatus) {
  if (problem) return PROBLEMS[problem];
  if (syncedAt !== null && recipes.kept >= recipes.total) {
    return "Wszystkie przepisy są zapisane na tym urządzeniu.";
  }
  if (isRunning) return "Zapisuję przepisy na tym urządzeniu…";
  if (recipes.kept > 0) return "Na tym urządzeniu jest na razie tylko część przepisów.";
  return "Na tym urządzeniu nie ma jeszcze zapisanych przepisów.";
}

export function formatSyncTime(time: number, now = new Date()): string {
  const date = new Date(time);
  const hour = date.toLocaleTimeString("pl-PL", { hour: "numeric", minute: "2-digit" });
  if (date.toDateString() === now.toDateString()) return `dzisiaj o ${hour}`;
  const day = date.toLocaleDateString("pl-PL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return `${day} o ${hour}`;
}

/** What this device has of the cookbook, and what the cookbook does not have yet. */
export function OfflineStatus() {
  const status = useSyncStatus();
  const isOnline = useConnection() === "online";
  const { isRunning, syncedAt, recipes, photos } = status;
  const isLoading = isRunning && recipes.kept < recipes.total;

  return (
    <div className="flex flex-col gap-5">
      <section
        aria-label="Stan zapisanych przepisów"
        className="flex flex-col gap-4 rounded-card surface-card p-5"
      >
        <p role="status" className="font-medium">
          {describeStatus(status)}
        </p>
        {isLoading && (
          <ProgressBar label="Zapisuję przepisy" value={recipes.kept / recipes.total} />
        )}
        <dl className="flex max-w-md flex-col gap-1">
          <Row label="Przepisy" value={`${recipes.kept} z ${recipes.total}`} />
          {photos.total > 0 && (
            <Row label="Zdjęcia" value={`${photos.kept} z ${photos.total}`} />
          )}
          {syncedAt !== null && (
            <Row label="Ostatnio sprawdzono" value={formatSyncTime(syncedAt)} />
          )}
        </dl>
        {isOnline ? (
          <div>
            <Button
              variant="secondary"
              icon="retry"
              pending={isRunning}
              onClick={() => void updateCopyNow()}
            >
              Sprawdź teraz
            </Button>
          </div>
        ) : (
          <OnlineOnlyNote />
        )}
      </section>
      <KeptRecipes />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    // With large text, the value goes below its name in one piece.
    <div className="flex flex-wrap justify-between gap-x-6">
      <dt className="text-ink-secondary">{label}</dt>
      <dd className="whitespace-nowrap">{value}</dd>
    </div>
  );
}
