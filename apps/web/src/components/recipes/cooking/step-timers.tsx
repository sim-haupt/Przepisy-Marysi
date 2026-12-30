"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { allowSound } from "@/lib/cooking/alarm-sound";
import {
  choicesOf,
  type Duration,
  findDurations,
  formatDuration,
  formatRange,
} from "@/lib/cooking/durations";
import { offerNotifications } from "@/lib/cooking/timer-notifications";
import { startTimer, useTimers } from "@/lib/cooking/timers";
import { Button } from "../../ui/button";
import { BottomSheet } from "../../ui/modal";
import { AlarmNote, TimerClock, TimerControls } from "./timer-controls";

type StepTimersProps = {
  recipe: { id: string; name: string };
  step: { id: string; text: string };
  stepNumber: number;
};

/** A timer for every time that the step names. Nothing for the others. */
export function StepTimers({ step, ...props }: StepTimersProps) {
  const durations = useMemo(() => findDurations(step.text), [step.text]);
  return durations.map((duration) => (
    <StepTimer
      key={`${duration.min}-${duration.max}`}
      id={`${step.id}:${duration.min}-${duration.max}`}
      duration={duration}
      {...props}
    />
  ));
}

function StepTimer({
  id,
  duration,
  recipe,
  stepNumber,
}: Omit<StepTimersProps, "step"> & { id: string; duration: Duration }) {
  const { timers, now } = useTimers();
  const timer = timers.find((timer) => timer.id === id);
  const [isChoosing, setIsChoosing] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const isActive = timer !== undefined;
  const wasActive = useRef(isActive);

  // The pressed button is gone, so the focus goes to what has taken its place.
  useEffect(() => {
    if (wasActive.current === isActive) return;
    wasActive.current = isActive;
    const focused = document.activeElement;
    if (focused && focused !== document.body) return;
    const target = isActive ? group.current : group.current?.querySelector("button");
    target?.focus({ preventScroll: true });
  }, [isActive]);

  function start(seconds: number) {
    allowSound();
    offerNotifications();
    startTimer({ id, recipeId: recipe.id, recipeName: recipe.name, stepNumber, seconds });
    setIsChoosing(false);
  }

  if (timer)
    return (
      <div
        ref={group}
        role="group"
        tabIndex={-1}
        aria-label={`Minutnik, krok ${stepNumber}`}
        className="flex flex-col gap-3 rounded-tile surface-card p-3"
      >
        <TimerClock timer={timer} now={now} />
        <TimerControls timer={timer} now={now} />
        <AlarmNote />
      </div>
    );

  const choices = choicesOf(duration);
  return (
    <div ref={group}>
      <Button
        variant="secondary"
        icon="timer"
        onClick={() => (choices.length > 1 ? setIsChoosing(true) : start(choices[0]!))}
      >
        {`Uruchom minutnik\u00a0— ${formatRange(duration).replaceAll(" ", "\u00a0")}`}
      </Button>
      {choices.length > 1 && (
        <BottomSheet
          open={isChoosing}
          onClose={() => setIsChoosing(false)}
          title="Na ile nastawić minutnik?"
        >
          <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-3">
            {choices.map((seconds) => (
              <Button key={seconds} variant="secondary" onClick={() => start(seconds)}>
                {formatDuration(seconds)}
              </Button>
            ))}
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
