"use client";

import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
} from "react";

type WheelProps = {
  /** What is chosen, such as "Minuty". It stands above the wheel. */
  label: string;
  /** The wheel goes from 0 to this number. */
  max: number;
  value: number;
  onChange: (value: number) => void;
  /** The value with its unit for screen readers: "10 min". */
  valueText: string;
};

/** Side by side, with one band behind the chosen numbers. */
export function Wheels({ children }: { children: ReactNode }) {
  return (
    <div className="relative grid auto-cols-fr grid-flow-col">
      <div className="absolute inset-x-0 bottom-24 h-12 rounded-control bg-surface-subtle forced-colors:border-2 [@media(max-height:36rem)]:bottom-12" />
      {children}
    </div>
  );
}

/**
 * Numbers that turn under the finger and stop in the middle, as in the clock of a phone. Pressing a
 * number that is in sight chooses it, too, and so do the arrow keys.
 */
export function Wheel({ label, max, value, onChange, valueText }: WheelProps) {
  const wheel = useRef<HTMLDivElement>(null);
  const rowHeight = () =>
    wheel.current!.querySelector("li")!.getBoundingClientRect().height;

  function turnTo(next: number, behavior: ScrollBehavior) {
    const target = Math.min(Math.max(next, 0), max);
    wheel.current!.scrollTo({ top: target * rowHeight(), behavior });
  }

  // A closed dialog has no size, and larger text has larger rows.
  const showValue = useEffectEvent(() => {
    if (rowHeight() > 0) turnTo(value, "instant");
  });
  useEffect(() => {
    const observer = new ResizeObserver(() => showValue());
    observer.observe(wheel.current!.querySelector("li")!);
    return () => observer.disconnect();
  }, []);

  function handleScroll() {
    const height = rowHeight();
    if (height === 0) return;
    const next = Math.round(wheel.current!.scrollTop / height);
    if (next !== value && next >= 0 && next <= max) onChange(next);
  }

  function handleKeyDown(event: KeyboardEvent) {
    // Where the wheel is. `value` follows a moment later, too late for a key that is held down.
    const now = Math.round(wheel.current!.scrollTop / rowHeight());
    const next = {
      ArrowUp: now + 1,
      ArrowRight: now + 1,
      ArrowDown: now - 1,
      ArrowLeft: now - 1,
      PageUp: now + 10,
      PageDown: now - 10,
      Home: 0,
      End: max,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    turnTo(next, "instant");
  }

  function handleClick(event: MouseEvent) {
    const row = (event.target as Element).closest("li");
    if (!row) return;
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    turnTo(Number(row.textContent), isCalm ? "instant" : "smooth");
  }

  return (
    <div className="relative flex min-w-0 flex-col gap-1 text-center">
      <span
        aria-hidden
        className="text-[min(var(--type-small),4.4vw)] text-ink-secondary"
      >
        {label}
      </span>
      <div
        ref={wheel}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueText}
        onScroll={handleScroll}
        onKeyDown={handleKeyDown}
        onClick={handleClick}
        className="h-60 snap-y snap-mandatory [scrollbar-width:none] overflow-y-scroll overscroll-contain rounded-control focus-visible:-outline-offset-3 [&::-webkit-scrollbar]:hidden [@media(max-height:36rem)]:h-36"
      >
        <ul className="py-24 [@media(max-height:36rem)]:py-12">
          {Array.from({ length: max + 1 }, (_, number) => (
            <li
              key={number}
              className={`flex h-12 cursor-pointer snap-center items-center justify-center text-section tabular-nums select-none ${number === value ? "" : "font-normal text-ink-muted"}`}
            >
              {number}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
