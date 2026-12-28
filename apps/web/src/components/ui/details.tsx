import type { ReactNode } from "react";

/** Names with their values, one below the other. */
export function Details({ children }: { children: ReactNode }) {
  return <dl className="flex max-w-md flex-col gap-1">{children}</dl>;
}

export function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    // With large text, the value goes below its name in one piece.
    <div className="flex flex-wrap justify-between gap-x-6">
      <dt className="text-ink-secondary">{label}</dt>
      <dd className="whitespace-nowrap">{value}</dd>
    </div>
  );
}
