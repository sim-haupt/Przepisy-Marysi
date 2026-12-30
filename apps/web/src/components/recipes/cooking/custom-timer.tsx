"use client";

import { useState } from "react";
import { allowSound } from "@/lib/cooking/alarm-sound";
import { formatDuration } from "@/lib/cooking/durations";
import { offerNotifications } from "@/lib/cooking/timer-notifications";
import { startTimer } from "@/lib/cooking/timers";
import { Button, RoundButton } from "../../ui/button";
import { Icon } from "../../ui/icon";
import { BottomSheet } from "../../ui/modal";
import { Wheel, Wheels } from "../../ui/wheel";
import { AlarmNote } from "./timer-controls";

type CustomTimerProps = { recipe: { id: string; name: string } };

/** A timer for any time, whatever the steps say. It runs in the bar above the navigation. */
export function CustomTimerButton({ recipe }: CustomTimerProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <RoundButton
        label="Minutnik"
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        <Icon name="timer" />
      </RoundButton>
      <BottomSheet open={isOpen} onClose={() => setIsOpen(false)} title="Minutnik">
        <ChooseTime recipe={recipe} onStart={() => setIsOpen(false)} />
      </BottomSheet>
    </>
  );
}

function ChooseTime({ recipe, onStart }: CustomTimerProps & { onStart: () => void }) {
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(10);
  const [seconds, setSeconds] = useState(0);
  const total = hours * 3600 + minutes * 60 + seconds;

  function start() {
    allowSound();
    offerNotifications();
    startTimer({
      // Each one is new, so that several can run at the same time.
      id: `custom:${Date.now()}`,
      recipeId: recipe.id,
      recipeName: recipe.name,
      stepNumber: null,
      seconds: total,
    });
    onStart();
  }

  return (
    <>
      <Wheels>
        <Wheel
          label="Godziny"
          max={23}
          value={hours}
          onChange={setHours}
          valueText={`${hours} godz.`}
        />
        <Wheel
          label="Minuty"
          max={59}
          value={minutes}
          onChange={setMinutes}
          valueText={`${minutes} min`}
        />
        <Wheel
          label="Sekundy"
          max={59}
          value={seconds}
          onChange={setSeconds}
          valueText={`${seconds} s`}
        />
      </Wheels>
      <Button icon="timer" fullWidth disabled={total === 0} onClick={start}>
        {total === 0
          ? "Najpierw ustaw czas"
          : `Uruchom\u00a0— ${formatDuration(total).replaceAll(" ", "\u00a0")}`}
      </Button>
      <AlarmNote />
    </>
  );
}
