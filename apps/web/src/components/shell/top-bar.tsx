import type { ReactNode } from "react";
import { AppearanceButton } from "./appearance-button";
import { BackButton } from "./back-button";

type TopBarProps = {
  /** Where the page belongs. Its own heading follows below. */
  title?: string;
  /** The page behind this one. */
  back: string;
  /** Round controls on the right. Without them, there is "Aa". */
  children?: ReactNode;
};

/** The top of every page that lies below another one. The pages of the navigation have a `PageHeader`. */
export function TopBar({ title, back, children }: TopBarProps) {
  return (
    <div className="mb-4 grid grid-cols-[auto_1fr_auto] items-center gap-[min(0.5rem,2vw)] md:mb-5 md:grid-cols-[1fr_auto_1fr]">
      <div>
        <BackButton to={back} />
      </div>
      <p className="min-w-0 text-center text-[min(var(--type-name),5.5vw)] leading-tight font-medium">
        {title}
      </p>
      <div className="flex justify-end gap-[min(0.5rem,2vw)]">
        {children ?? <AppearanceButton />}
      </div>
    </div>
  );
}
