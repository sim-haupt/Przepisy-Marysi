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
 * Keeps the main action of a long form in view, above the navigation. Put it last in the
 * form. On a very low screen, such as a phone on its side, it stays at the end instead.
 */
export function ActionBar({ children }: { children: ReactNode }) {
  const bar = useMeasuredHeight<HTMLDivElement>("--action-bar-height");
  return (
    <div
      ref={bar}
      className="sticky bottom-(--navigation-height,0px) z-10 -mx-5 flex flex-col gap-2 border-t border-border bg-background px-5 py-3 sm:mx-0 sm:px-0 [@media(max-height:30rem)]:static"
    >
      {children}
    </div>
  );
}
