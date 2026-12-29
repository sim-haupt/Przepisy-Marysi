"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { RoundButton } from "../ui/button";
import { Icon } from "../ui/icon";
import { AppearanceButton } from "./appearance-button";

type TopBarProps = {
  /** Where the page belongs. Its own heading follows below. */
  title?: ReactNode;
  /**
   * The page behind this one. "Wstecz" returns to where the user came from, with its search,
   * filters and place. Someone who opened the address directly gets to this page instead.
   */
  back: string;
  /** Round controls on the right. Without them, there is "Aa". */
  children?: ReactNode;
};

/** The top of every page that lies below another one. */
export function TopBar({ title, back, children }: TopBarProps) {
  const router = useRouter();

  function goBack() {
    // The list of entries contains only pages of this site. Older browsers do not have it.
    const navigation = "navigation" in window ? window.navigation : undefined;
    if (navigation?.canGoBack ?? window.history.length > 1) router.back();
    else router.push(back);
  }

  return (
    <div className="mb-4 grid grid-cols-[auto_1fr_auto] items-center gap-2 md:mb-5 md:grid-cols-[1fr_auto_1fr]">
      <div>
        <RoundButton label="Wstecz" onClick={goBack}>
          <Icon name="back" />
        </RoundButton>
      </div>
      <p className="min-w-0 text-center text-[min(var(--type-name),5.5vw)] leading-tight font-medium">
        {title}
      </p>
      <div className="flex justify-end gap-2">{children ?? <AppearanceButton />}</div>
    </div>
  );
}
