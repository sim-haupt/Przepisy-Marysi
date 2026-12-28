import type { ReactNode } from "react";
import { BrandName } from "./brand-mark";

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
 * The first word in charcoal and the rest in black. Only for the title of a recipe and the main
 * heading of a page. The text wraps where it needs to, and is read as one.
 */
function TwoTone({ children }: { children: string }) {
  const first = FIRST_PART.exec(children.trim())?.[0];
  if (!first) return children;
  return (
    <>
      <span className="font-normal text-heading-muted">{first}</span>
      {children.trim().slice(first.length)}
    </>
  );
}

/** A whole sentence stays in one colour. */
const isShort = (text: ReactNode): text is string =>
  typeof text === "string" && text.trim().split(/\s+/).length <= 3;

/** The one main heading of a page. */
export function PageHeading({ children }: { children: ReactNode }) {
  return (
    <h1 className="text-page">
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
  /** A text button or link that belongs to the section. */
  action?: ReactNode;
};

export function SectionHeading({ children, id, level = 2, action }: SectionHeadingProps) {
  const Heading = `h${level}` as const;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
      <Heading id={id} className="min-w-0 text-section">
        {children}
      </Heading>
      {action && <div className="-mx-3">{action}</div>}
    </div>
  );
}
