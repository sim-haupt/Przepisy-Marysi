"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  allowSound,
  releaseSound,
  startAlarm,
  stopAlarm,
  useSoundState,
} from "@/lib/cooking/alarm-sound";
import { formatClock, formatDuration } from "@/lib/cooking/durations";
import {
  goToStep,
  neighbourStep,
  pauseReading,
  type Reading,
  resumeReading,
  stopReading,
  useReading,
} from "@/lib/cooking/reader";
import {
  type CookingTimer,
  isFinished,
  remainingOf,
  removeTimer,
  useTimers,
} from "@/lib/cooking/timers";
import { BarButton, Button, ButtonLink } from "../../ui/button";
import { Icon } from "../../ui/icon";
import { BottomSheet } from "../../ui/modal";
import { AlarmNote, TimerClock, TimerControls } from "./timer-controls";

// On a phone that lies on its side it is beside the navigation, or above it when the text is large.
const BAR =
  "w-full min-w-0 max-w-lg [@media(max-height:30rem)]:flex-[1_1_13rem] rounded-tile surface-panel motion-safe:animate-appear forced-colors:border-2";

/** What goes on while the user cooks, above the navigation of every page. */
export function CookingDock() {
  const reading = useReading();
  return (
    <>
      {reading && <ReadingBar reading={reading} />}
      <TimerBar />
    </>
  );
}

const placeOf = ({ recipeName, stepNumber, seconds }: CookingTimer) =>
  `${stepNumber === null ? `Minutnik ${formatDuration(seconds)}` : `Krok ${stepNumber}`}, ${recipeName}`;

/** Rings when a timer ends, and gets the sound ready before. */
function useAlarm(timers: CookingTimer[], now: number) {
  const sound = useSoundState();
  const rung = useRef(new Set<string>());
  const finished = timers
    .filter((timer) => isFinished(timer, now))
    .map(({ id, endsAt }) => `${id} ${endsAt}`)
    .join();

  useEffect(() => {
    if (!finished) return stopAlarm();
    const ended = finished.split(",");
    if (ended.every((timer) => rung.current.has(timer))) return;
    rung.current = new Set(ended);
    // The voice would drown the alarm.
    pauseReading();
    startAlarm();
  }, [finished]);

  const hasTimers = timers.length > 0;
  useEffect(() => {
    if (hasTimers) return releaseSound;
  }, [hasTimers]);

  // After a reload, any press on the page is enough.
  useEffect(() => {
    if (!hasTimers || sound !== "waiting") return;
    document.addEventListener("click", allowSound);
    document.addEventListener("keydown", allowSound);
    return () => {
      document.removeEventListener("click", allowSound);
      document.removeEventListener("keydown", allowSound);
    };
  }, [hasTimers, sound]);
  return hasTimers && sound === "waiting";
}

function TimerBar() {
  const { timers, now } = useTimers();
  const isSoundWaiting = useAlarm(timers, now);
  const pathname = usePathname();
  /** Where the list was opened. "Otwórz przepis" leads to another page and so closes it. */
  const [openOn, setOpenOn] = useState<string | null>(null);

  // The one that has ended, or the one that ends next. Paused ones come last.
  const order = [...timers].sort(
    (a, b) =>
      Number(a.endsAt === null) - Number(b.endsAt === null) ||
      remainingOf(a, now) - remainingOf(b, now),
  );
  const [first, ...others] = order;
  const hasEnded = first && isFinished(first, now);

  return (
    <>
      {/* Always on the page, because screen readers miss a region that has just appeared. */}
      <div role="alert" className="sr-only">
        {hasEnded && `Czas minął: ${placeOf(first)}`}
      </div>
      {first && (
        <div className={`${BAR} flex items-center gap-1 p-1.5`}>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setOpenOn(pathname)}
            className="flex min-h-12 min-w-0 grow cursor-pointer items-center gap-3 rounded-control px-3 py-1 text-left hover:bg-surface-hover focus-visible:-outline-offset-3"
          >
            <span className="text-accent-text">
              <Icon name={first.endsAt === null ? "pause" : "timer"} />
            </span>
            <span className="min-w-0 grow">
              <span className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-section tabular-nums">
                  <span className="sr-only">Minutnik: </span>
                  {hasEnded ? "Czas minął" : formatClock(remainingOf(first, now))}
                </span>
                {others.length > 0 && (
                  <span className="text-small text-ink-secondary">
                    i jeszcze {others.length}
                  </span>
                )}
              </span>
              {isSoundWaiting && !hasEnded ? (
                <span className="block text-small text-ink-secondary">
                  Dotknij, żeby włączyć dźwięk
                </span>
              ) : (
                <span className="block truncate text-small text-ink-secondary">
                  {placeOf(first)}
                </span>
              )}
            </span>
            {!hasEnded && <Icon name="up" size="small" />}
          </button>
          {hasEnded && (
            <Button
              aria-label={`Wyłącz: ${placeOf(first)}`}
              onClick={() => removeTimer(first.id)}
            >
              Wyłącz
            </Button>
          )}
        </div>
      )}
      <BottomSheet
        open={openOn === pathname && order.length > 0}
        onClose={() => setOpenOn(null)}
        title="Minutniki"
      >
        <ul className="flex flex-col gap-3">
          {order.map((timer) => {
            const page = `/przepisy/${timer.recipeId}`;
            return (
              <li
                key={timer.id}
                aria-label={placeOf(timer)}
                className="flex flex-col gap-3 rounded-tile surface-card p-4"
              >
                <p className="font-medium">{placeOf(timer)}</p>
                <TimerClock timer={timer} now={now} />
                <TimerControls timer={timer} now={now} />
                {pathname !== page && (
                  <div>
                    <ButtonLink variant="text" icon="recipe" href={page}>
                      Otwórz przepis
                    </ButtonLink>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <AlarmNote />
      </BottomSheet>
    </>
  );
}

const STATUS: Record<Reading["status"], string> = {
  reading: "Czytam",
  paused: "Wstrzymane",
  finished: "Przeczytane",
  failed: "",
};

function ReadingBar({ reading }: { reading: Reading }) {
  // A page that is left or reloaded would go on talking.
  useEffect(() => {
    window.addEventListener("pagehide", stopReading);
    return () => window.removeEventListener("pagehide", stopReading);
  }, []);

  function stop() {
    stopReading();
    // Back to where the reading was started.
    document
      .querySelector<HTMLElement>("[data-read-aloud] button")
      ?.focus({ preventScroll: true });
  }

  if (reading.status === "failed")
    return (
      <div className={`${BAR} flex flex-col gap-3 p-4`}>
        <p role="alert">Nie udało się włączyć czytania. Spróbuj jeszcze raz.</p>
        <div className="flex flex-wrap gap-3">
          <Button icon="retry" onClick={resumeReading}>
            Spróbuj ponownie
          </Button>
          <Button variant="secondary" onClick={stop}>
            Zamknij
          </Button>
        </div>
      </div>
    );

  const hasSteps = reading.parts.some(({ stepId }) => stepId !== undefined);
  return (
    <section
      aria-label="Czytanie na głos"
      className={`${BAR} @container flex flex-col gap-1 p-2`}
    >
      <p className="truncate px-2 text-small text-ink-secondary">
        {STATUS[reading.status]}: {reading.parts[reading.part]?.title}
      </p>
      <div className="grid auto-cols-fr grid-flow-col items-start justify-items-center">
        {hasSteps && (
          <BarButton
            icon="previous-step"
            label="Poprzedni krok"
            aria-disabled={neighbourStep(reading, -1) === undefined}
            onClick={() => goToStep(-1)}
          />
        )}
        {reading.status === "reading" ? (
          <BarButton icon="pause" label="Wstrzymaj" onClick={pauseReading} />
        ) : (
          <BarButton
            icon="play"
            label={reading.status === "paused" ? "Kontynuuj" : "Odtwórz"}
            onClick={resumeReading}
          />
        )}
        {hasSteps && (
          <BarButton
            icon="next-step"
            label="Następny krok"
            aria-disabled={neighbourStep(reading, 1) === undefined}
            onClick={() => goToStep(1)}
          />
        )}
        <BarButton icon="stop" label="Zatrzymaj" onClick={stop} />
      </div>
    </section>
  );
}
