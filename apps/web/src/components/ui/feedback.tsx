import type { ReactNode } from "react";
import { Icon } from "./icon";

type ErrorMessageProps = {
  title?: string;
  /** What to do next. */
  children: ReactNode;
  action?: ReactNode;
};

/** Stays on the screen until the problem is solved. Never report an error in a toast. */
export function ErrorMessage({ title, children, action }: ErrorMessageProps) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-control bg-destructive-soft p-5 forced-colors:border-2">
      <div role="alert" className="flex items-start gap-3">
        <span className="mt-0.5 text-destructive">
          <Icon name="error" size="large" />
        </span>
        <div className="min-w-0">
          {title && <p className="font-bold">{title}</p>}
          <p>{children}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

/** Always says what is loading. Without motion, the text alone is enough. */
export function LoadingIndicator({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-start gap-3">
      <span className="mt-0.5 text-primary">
        <Icon name="loading" size="large" />
      </span>
      {children}
    </p>
  );
}

/** How far something has come, from 0 to 1. Without `value`, it is only known to go on. */
export function ProgressBar({ label, value }: { label: string; value?: number }) {
  const percent = value === undefined ? undefined : Math.round(value * 100);
  return (
    <div className="flex flex-col gap-2">
      <p aria-hidden className="text-secondary text-text-secondary">
        {label}
        {percent !== undefined && ` ${percent}%`}
      </p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-3 overflow-hidden rounded-full border border-control bg-surface"
      >
        <div
          className={`h-full bg-primary forced-colors:bg-[Highlight] ${percent === undefined ? "motion-safe:animate-pulse" : ""}`}
          style={{ width: `${percent ?? 100}%` }}
        />
      </div>
    </div>
  );
}

const SHAPES = {
  line: "block h-5 w-full rounded-mark",
  "short-line": "block h-5 w-3/5 rounded-mark",
  fill: "block size-full",
};

/** A quiet block in place of content. Hidden from screen readers. */
export function Skeleton({ shape = "line" }: { shape?: keyof typeof SHAPES }) {
  return (
    <span
      aria-hidden
      className={`${SHAPES[shape]} bg-soft motion-safe:animate-pulse forced-colors:border`}
    />
  );
}

type EmptyStateProps = {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  headingLevel?: 2 | 3;
};

/** A blank notebook page that says how to fill it. */
export function EmptyState({
  title,
  children,
  action,
  headingLevel = 2,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className="notebook-page overflow-hidden rounded-control border border-border p-4 pl-11">
      <div className="flex flex-col items-start gap-4 rounded-image bg-(--paper) p-4">
        <Heading className="font-heading text-section font-semibold">{title}</Heading>
        <p>{children}</p>
        {action}
      </div>
    </div>
  );
}
