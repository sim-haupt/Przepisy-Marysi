import type { ReactNode } from "react";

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
