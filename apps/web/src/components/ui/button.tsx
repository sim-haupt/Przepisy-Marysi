import Link from "next/link";
import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { Icon, type IconName } from "./icon";

type Variant = "primary" | "secondary" | "destructive" | "text";

const BASE =
  "inline-flex cursor-pointer items-center justify-center gap-3 rounded-control text-center text-button font-bold transition-colors";

const VARIANTS: Record<Variant, string> = {
  primary: "min-h-14 bg-primary px-6 py-3 text-on-primary hover:bg-primary-hover",
  secondary: "min-h-14 bg-soft px-6 py-3 text-primary hover:bg-soft-hover",
  destructive:
    "min-h-14 bg-destructive px-6 py-3 text-on-destructive hover:bg-destructive-hover",
  text: "min-h-12 px-3 py-2 text-primary underline decoration-2 underline-offset-4 hover:text-primary-hover",
};

/* Windows high contrast mode removes background colours, so a border appears instead. */
const FORCED_COLORS = "forced-colors:border-2 forced-colors:border-solid";

const DISABLED =
  "inline-flex min-h-14 cursor-not-allowed items-center justify-center gap-3 rounded-control border-2 border-dashed border-control bg-transparent px-6 py-3 text-center text-button font-bold text-text-secondary";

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
  /** Fills the icon, for something that is switched on. Pass `aria-pressed` too. */
  filled?: boolean;
};

const ICON_BUTTON =
  "inline-flex min-h-12 min-w-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-control text-secondary font-bold text-primary transition-colors hover:bg-soft disabled:cursor-not-allowed disabled:text-text-secondary aria-disabled:cursor-not-allowed aria-disabled:bg-transparent aria-disabled:text-text-secondary";

/** An icon with a short label below it. */
export function IconButton({
  icon,
  label,
  about,
  labelHidden = false,
  filled,
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      {...props}
      aria-label={about ? `${label}: ${about}` : labelHidden ? label : undefined}
      className={`${ICON_BUTTON} ${labelHidden ? "" : "px-3 py-2"}`}
    >
      <Icon name={icon} size={labelHidden ? "medium" : "large"} filled={filled} />
      {!labelHidden && label}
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
    <a href={href} download aria-label={name} className={`${ICON_BUTTON} px-3 py-2`}>
      <Icon name="download" size="large" />
      {label}
    </a>
  );
}
