import type { ReactNode } from "react";
import { BrandName } from "./brand-mark";
import { Icon, type IconName } from "./icon";

/** The name of the cookbook as the main heading of a page. */
export function AppTitle() {
  return (
    <h1 className="text-name font-medium">
      <BrandName />
    </h1>
  );
}

/** Very short words, such as "Na" or "Z", stay together with the next one. */
const FIRST_PART = /^(?:\S{1,2}\s+)*\S+(?=\s)/;

/**
 * The first word in the muted colour of the theme and the rest in dark text. Only for the title of a recipe and the main
 * heading of a page. The text wraps where it needs to, and is read as one.
 */
function TwoTone({ children }: { children: string }) {
  const first = FIRST_PART.exec(children.trim())?.[0];
  if (!first) return children;
  return (
    <>
      <span className="text-heading-muted">{first}</span>
      {children.trim().slice(first.length)}
    </>
  );
}

/** A whole sentence stays in one colour. */
const isShort = (text: ReactNode): text is string =>
  typeof text === "string" && text.trim().split(/\s+/).length <= 3;

type PageHeadingProps = {
  children: ReactNode;
  /** Between the round controls at the top, where it has to fit into a line. */
  inHeader?: boolean;
};

/** The one main heading of a page. */
export function PageHeading({ children, inHeader = false }: PageHeadingProps) {
  return (
    <h1 className={inHeader ? "text-header" : "text-page"}>
      {isShort(children) ? <TwoTone>{children}</TwoTone> : children}
    </h1>
  );
}

/** The name of a recipe on its own page. */
export function RecipeTitle({ children }: { children: string }) {
  return (
    <h1 className="text-recipe">
      <TwoTone>{children}</TwoTone>
    </h1>
  );
}

type SectionHeadingProps = {
  children: ReactNode;
  id?: string;
  level?: 2 | 3;
  icon?: IconName;
  /** How many things the section holds, and the words for screen readers. */
  count?: { value: number; label: string };
  /** A button or link that belongs to the section. */
  action?: ReactNode;
};

export function SectionHeading({
  children,
  id,
  level = 2,
  icon,
  count,
  action,
}: SectionHeadingProps) {
  const Heading = `h${level}` as const;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
      <div className="flex min-w-0 items-center gap-2.5">
        {icon && (
          <span className="text-accent-text">
            <Icon name={icon} size="large" />
          </span>
        )}
        <Heading id={id} className="min-w-0 text-section">
          {children}
        </Heading>
        {count && (
          <span className="min-w-9 rounded-full bg-accent-soft px-2.5 py-0.5 text-center text-small font-medium tabular-nums">
            <span aria-hidden>{count.value}</span>
            <span className="sr-only">{count.label}</span>
          </span>
        )}
      </div>
      {action && <div className="-mx-3">{action}</div>}
    </div>
  );
}
