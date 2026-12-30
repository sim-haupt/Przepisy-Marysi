import Link from "next/link";
import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { Icon, type IconName } from "./icon";

type Variant = "primary" | "secondary" | "destructive" | "destructive-soft" | "text";

const BASE =
  "inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full text-center text-control font-medium transition-colors";

const FILLED = "min-h-12.5 px-6 py-2.5";

const VARIANTS: Record<Variant, string> = {
  primary: `${FILLED} bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-active`,
  secondary: `${FILLED} surface-control font-normal text-ink hover:bg-surface-control-hover active:bg-surface-control-active`,
  destructive: `${FILLED} bg-danger text-on-danger hover:bg-danger-hover active:bg-danger-hover`,
  "destructive-soft": `${FILLED} bg-danger-soft text-danger hover:bg-danger-soft-hover active:bg-danger-soft-hover`,
  text: "min-h-12 px-3 py-2 text-accent-text hover:bg-surface-hover active:bg-surface-hover",
};

/* Windows high contrast mode removes background colours, so a border appears instead. */
const FORCED_COLORS = "forced-colors:border-2 forced-colors:border-solid";

const DISABLED =
  "inline-flex min-h-12.5 cursor-not-allowed items-center justify-center gap-2.5 rounded-full bg-surface-subtle px-6 py-2.5 text-center text-control text-ink-muted";

function classes(variant: Variant, fullWidth: boolean) {
  return `${BASE} ${VARIANTS[variant]} ${variant === "text" ? "" : FORCED_COLORS} ${fullWidth ? "w-full" : ""}`;
}

type Shared = {
  variant?: Variant;
  icon?: IconName;
  fullWidth?: boolean;
  children: ReactNode;
};

type ButtonProps = Shared &
  Omit<ComponentProps<"button">, "className" | "style" | "children"> & {
    /**
     * The action is running. The button ignores presses but keeps the focus, which a
     * disabled one would lose. Say what is happening in the label: "Zapisuję…".
     */
    pending?: boolean;
  };

export function Button({
  variant = "primary",
  icon,
  fullWidth = false,
  pending = false,
  disabled,
  onClick,
  children,
  ...props
}: ButtonProps) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (pending) event.preventDefault();
    else onClick?.(event);
  }

  return (
    <button
      type="button"
      {...props}
      disabled={disabled}
      aria-disabled={pending || undefined}
      onClick={handleClick}
      className={
        disabled
          ? `${DISABLED} ${fullWidth ? "w-full" : ""}`
          : `${classes(variant, fullWidth)} aria-disabled:cursor-wait`
      }
    >
      {pending ? <Icon name="loading" /> : icon && <Icon name={icon} />}
      <span className="min-w-0">{children}</span>
    </button>
  );
}

/** Looks like a button and leads to another page. */
export function ButtonLink({
  variant = "primary",
  icon,
  fullWidth = false,
  href,
  children,
}: Shared & { href: string }) {
  return (
    <Link href={href} className={classes(variant, fullWidth)}>
      {icon && <Icon name={icon} />}
      <span className="min-w-0">{children}</span>
    </Link>
  );
}

/**
 * Buttons with one or two short words that always stay in one row. On a phone they fill its width,
 * and where the words do not fit beside the pictures, they go below them. With the largest text on a
 * small phone, the words are a little smaller. Needs a `@container`.
 */
export function ButtonRow({ children }: { children: ReactNode }) {
  return <div className={ROW}>{children}</div>;
}

/* Only the buttons, because their dialogs are beside them. */
const ROW =
  "flex gap-2 @min-[32rem]:gap-3 @max-[32rem]:[&>:is(a,button)]:grow @max-[32rem]:[&>:is(a,button)]:gap-2 @max-[32rem]:[&>:is(a,button)]:px-2 @max-[21rem]:[&>:is(a,button)]:flex-col @max-[21rem]:[&>:is(a,button)]:gap-1 @max-[21rem]:[&>:is(a,button)]:rounded-tile @max-[21rem]:[&>:is(a,button)]:px-1 @max-[15rem]:gap-1 @max-[15rem]:[&>:is(a,button)]:text-small";

type IconButtonProps = Omit<
  ComponentProps<"button">,
  "className" | "style" | "children" | "aria-label"
> & {
  icon: IconName;
  label: string;
  /** What the action belongs to, for screen readers: the name of the row in a list. */
  about?: string;
  /** Only for an X inside the thing that it clears or removes. */
  labelHidden?: boolean;
};

/**
 * One of the four controls in a bar above the navigation. Where their words do not fit side by side,
 * only the pictures stay, because a second row would hide the page. Needs a `@container`.
 */
export function BarButton({
  icon,
  label,
  onClick,
  ...props
}: Omit<IconButtonProps, "about" | "labelHidden">) {
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      title={label}
      onClick={props["aria-disabled"] === true ? undefined : onClick}
      className={CAPTIONED}
    >
      <span className={CIRCLE}>
        <Icon name={icon} />
      </span>
      <span aria-hidden className="hidden @min-[20rem]:inline">
        {label}
      </span>
    </button>
  );
}

const CAPTIONED =
  "group inline-flex min-w-16 cursor-pointer flex-col items-center gap-1 rounded-control px-1 py-1 text-small text-ink disabled:cursor-not-allowed disabled:text-ink-muted aria-disabled:cursor-not-allowed aria-disabled:text-ink-muted";

const CIRCLE =
  "flex size-11 items-center justify-center rounded-full surface-control transition-colors group-hover:bg-surface-control-hover group-active:bg-surface-control-active group-aria-disabled:bg-surface-subtle";

const BARE =
  "inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink focus-visible:-outline-offset-3";

/** An icon in a circle with a short label below it. */
export function IconButton({
  icon,
  label,
  about,
  labelHidden = false,
  onClick,
  ...props
}: IconButtonProps) {
  const isDisabled = props["aria-disabled"] === true;
  return (
    <button
      type="button"
      {...props}
      onClick={isDisabled ? undefined : onClick}
      aria-label={about ? `${label}: ${about}` : labelHidden ? label : undefined}
      className={labelHidden ? BARE : CAPTIONED}
    >
      {labelHidden ? (
        <Icon name={icon} />
      ) : (
        <>
          <span className={CIRCLE}>
            <Icon name={icon} />
          </span>
          {label}
        </>
      )}
    </button>
  );
}

/** Looks like an `IconButton` and saves a file of the API on the device. */
export function IconDownloadLink({
  href,
  label,
  name,
}: {
  href: string;
  label: string;
  /** The whole name for screen readers. It starts with the label. */
  name: string;
}) {
  return (
    <a href={href} download aria-label={name} className={CAPTIONED}>
      <span className={CIRCLE}>
        <Icon name="download" />
      </span>
      {label}
    </a>
  );
}

/*
 * The round controls at the top of a page and on photographs. They grow with the text, but
 * five of them, or four and a title, still fit on a phone 320 px wide.
 */
const ROUND =
  "inline-flex size-[min(3rem,max(48px,13vw))] shrink-0 cursor-pointer items-center justify-center rounded-full text-ink transition-colors";
const ROUND_ON_PAGE = `${ROUND} surface-control hover:bg-surface-control-hover active:bg-surface-control-active aria-pressed:bg-accent aria-pressed:text-on-accent`;
const ROUND_ON_PHOTO = `${ROUND} surface-photo hover:bg-surface-photo-hover active:bg-surface-photo-hover`;

type RoundButtonProps = Omit<
  ComponentProps<"button">,
  "className" | "style" | "aria-label" | "title"
> & {
  /** Its name for screen readers, and for a pointer that rests on it. */
  label: string;
  /** Lies on a photograph, whose colours nobody knows. */
  onPhoto?: boolean;
  /** An icon, or very short text such as "Aa". */
  children: ReactNode;
};

/**
 * A round control without a visible label. Only for the few that are always in one place. With
 * `aria-pressed`, it is filled with the accent colour while it is on.
 */
export function RoundButton({ label, onPhoto, children, ...props }: RoundButtonProps) {
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      title={label}
      className={onPhoto ? ROUND_ON_PHOTO : ROUND_ON_PAGE}
    >
      {children}
    </button>
  );
}

/** Looks like a `RoundButton` and leads to another page. */
export function RoundLink({
  href,
  label,
  icon,
}: {
  href: string;
  label: string;
  icon: IconName;
}) {
  return (
    <Link href={href} aria-label={label} title={label} className={ROUND_ON_PAGE}>
      <Icon name={icon} />
    </Link>
  );
}
