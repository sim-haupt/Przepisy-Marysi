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
    <div className="flex flex-col items-start gap-4 rounded-tile bg-danger-soft p-5 forced-colors:border-2">
      <div role="alert" className="flex items-start gap-3">
        <span className="mt-0.5 text-danger">
          <Icon name="error" />
        </span>
        <div className="min-w-0">
          {title && <p className="font-medium">{title}</p>}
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
    <p
      role="status"
      className="flex w-fit items-start gap-3 rounded-tile surface-default px-5 py-3.5"
    >
      <span className="mt-0.5 text-accent-text">
        <Icon name="loading" />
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
      <p aria-hidden className="text-small text-ink-secondary">
        {label}
        {percent !== undefined && ` ${percent}%`}
      </p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2.5 overflow-hidden rounded-full border border-outline bg-surface-elevated"
      >
        <div
          className={`h-full rounded-full bg-accent transition-[width] forced-colors:bg-[Highlight] ${percent === undefined ? "motion-safe:animate-pulse" : ""}`}
          style={{ width: `${percent ?? 100}%` }}
        />
      </div>
    </div>
  );
}

const SHAPES = {
  line: "block h-5 w-full rounded-small",
  "short-line": "block h-5 w-3/5 rounded-small",
  fill: "block size-full",
};

/** A quiet block in place of content. Hidden from screen readers. */
export function Skeleton({ shape = "line" }: { shape?: keyof typeof SHAPES }) {
  return (
    <span
      aria-hidden
      className={`${SHAPES[shape]} bg-surface-elevated motion-safe:animate-pulse forced-colors:border`}
    />
  );
}

type EmptyStateProps = {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  headingLevel?: 2 | 3;
};

/** Says how to fill what is empty. */
export function EmptyState({
  title,
  children,
  action,
  headingLevel = 2,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className="flex flex-col items-center gap-3 rounded-card surface-default px-6 py-10 text-center">
      <Heading className="text-section">{title}</Heading>
      <p className="max-w-md text-ink-secondary">{children}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
