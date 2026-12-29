"use client";

import type { ReactNode } from "react";
import { useMeasuredHeight } from "@/lib/use-measured-height";

/** The frame of pages outside the cookbook, such as activation and errors. */
export function StandalonePage({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-16">{children}</main>
  );
}

/** A page of the cookbook that is read or filled in: one column of text. */
export function ReadingColumn({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-3xl">{children}</div>;
}

/**
 * Keeps the main action of a long form in view, above the navigation and above the keyboard
 * of a phone. Put it last in the form. On a very low screen, such as a phone on its side, it
 * stays at the end instead.
 */
export function ActionBar({
  replacesNavigation = false,
  children,
}: {
  /** Hides the navigation of the cookbook, so that the only ways on are those in the bar. */
  replacesNavigation?: boolean;
  children: ReactNode;
}) {
  const bar = useMeasuredHeight<HTMLDivElement>("--action-bar-height");
  return (
    <div
      ref={bar}
      data-action-bar
      data-replaces-navigation={replacesNavigation || undefined}
      className="sticky bottom-[calc(var(--navigation-height,0px)+var(--keyboard-height,0px))] z-10 -mx-1 flex flex-col gap-2 rounded-card surface-panel p-3 forced-colors:border-2 [@media(max-height:30rem)]:static"
    >
      {children}
    </div>
  );
}
