"use client";

import { allowSound, useSoundState } from "@/lib/cooking/alarm-sound";
import { formatClock, formatDuration } from "@/lib/cooking/durations";
import {
  adjustmentOf,
  adjustTimer,
  type CookingTimer,
  isFinished,
  pauseTimer,
  putTimer,
  remainingOf,
  removeTimer,
  resumeTimer,
} from "@/lib/cooking/timers";
import { useTimerNotifications } from "@/lib/cooking/timer-notifications";
import { IconButton } from "../../ui/button";
import { useToast } from "../../ui/toast";
import { NotificationSetup } from "./notification-setup";

const TIME = new Intl.DateTimeFormat("pl", { hour: "numeric", minute: "2-digit" });

/** What is left, or since when the time is up. */
export function TimerClock({ timer, now }: { timer: CookingTimer; now: number }) {
  if (isFinished(timer, now))
    return (
      <p>
        <span className="block text-section">Czas minął</span>
        <span className="text-small text-ink-secondary">
          Koniec o {TIME.format(timer.endsAt!)}
        </span>
      </p>
    );
  return (
    <p>
      <span role="timer" className="block text-page tabular-nums">
        {formatClock(remainingOf(timer, now))}
      </span>
      <span className="text-small text-ink-secondary">
        {timer.endsAt === null
          ? "Wstrzymany"
          : `z ${formatDuration(timer.seconds)}, koniec o ${TIME.format(timer.endsAt)}`}
      </span>
    </p>
  );
}

export function TimerControls({ timer, now }: { timer: CookingTimer; now: number }) {
  const showToast = useToast();
  const { id } = timer;
  const adjustment = adjustmentOf(timer);
  const amount = formatDuration(adjustment).replace(" ", "\u00a0");
  const finished = isFinished(timer, now);

  function cancel() {
    removeTimer(id);
    showToast({
      message: "Minutnik został anulowany.",
      action: {
        label: "Cofnij",
        onPress: () => {
          allowSound();
          putTimer(timer);
        },
      },
    });
  }

  return (
    <div className="@container">
      <div className="grid grid-cols-2 items-start justify-items-center gap-x-1 gap-y-2 @min-[17rem]:grid-cols-4">
        {finished ? (
          <IconButton icon="check" label="Wyłącz" onClick={() => removeTimer(id)} />
        ) : (
          <>
            {timer.endsAt === null ? (
              <IconButton
                icon="play"
                label="Wznów"
                onClick={() => {
                  allowSound();
                  resumeTimer(id);
                }}
              />
            ) : (
              <IconButton icon="pause" label="Wstrzymaj" onClick={() => pauseTimer(id)} />
            )}
            <IconButton
              icon="less"
              label={`Odejmij ${amount}`}
              aria-disabled={remainingOf(timer, now) <= adjustment * 1000}
              onClick={() => adjustTimer(id, -adjustment)}
            />
          </>
        )}
        <IconButton
          icon="add"
          label={`Dodaj ${amount}`}
          onClick={() => {
            allowSound();
            adjustTimer(id, adjustment);
          }}
        />
        {!finished && <IconButton icon="close" label="Anuluj" onClick={cancel} />}
      </div>
    </div>
  );
}

/**
 * No website can ring while the phone sleeps, and nobody should find out from a burnt cake. Only a
 * notification comes through, and only once the API knows the timer.
 */
export function AlarmNote() {
  const sound = useSoundState();
  const { state, isMissing } = useTimerNotifications();
  const text =
    state === "on" && !isMissing
      ? "Gdy czas minie, dostaniesz powiadomienie, także przy zgaszonym ekranie. Urządzenie musi mieć wtedy internet."
      : sound === "unsupported"
        ? "Ta przeglądarka nie odtworzy dźwięku. Zaglądaj na ekran."
        : "Alarm zadzwoni, gdy książka jest otwarta na ekranie. Gdy ekran zgaśnie albo otworzysz inną aplikację, telefon może nie zadzwonić.";
  return (
    <>
      <p className="text-small text-ink-secondary">
        {state === "on" && isMissing && "Bez internetu powiadomienie nie przyjdzie. "}
        {text}
      </p>
      <NotificationSetup />
    </>
  );
}
