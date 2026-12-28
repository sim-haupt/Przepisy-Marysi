import type { ReactNode } from "react";

/** The name of the cookbook, on its first page. */
export function AppTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="font-heading text-app-title font-semibold text-primary">{children}</h1>
  );
}

/** The one main heading of every other page. */
export function PageHeading({ children }: { children: ReactNode }) {
  return <h1 className="font-heading text-page font-semibold">{children}</h1>;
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
      <Heading id={id} className="min-w-0 font-heading text-section font-semibold">
        {children}
      </Heading>
      {action && <div className="-mx-3">{action}</div>}
    </div>
  );
}
