"use client";

import { type ReactNode, useEffect } from "react";
import { watchKeyboard } from "@/lib/watch-keyboard";
import { useMeasuredHeight } from "@/lib/use-measured-height";
import { CookingDock } from "../recipes/cooking/cooking-dock";
import { AppHeader } from "./app-header";
import { AppNavigation } from "./app-navigation";
import { ConnectionNotice } from "./connection-notice";
import { OfflineSupport } from "./offline-support";

/** Surrounds every page of the cookbook. Its widest content is four recipe cards. */
export function AppShell({ children }: { children: ReactNode }) {
  useEffect(() => watchKeyboard(), []);
  // Notifications and the scroll position of a focused control keep clear of it.
  const bottom = useMeasuredHeight<HTMLDivElement>("--navigation-height");
  return (
    <div className="group/shell flex min-h-dvh flex-col">
      <div className="mx-auto w-full max-w-[80rem] grow pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-8 pl-[max(1rem,env(safe-area-inset-left))] md:px-8 md:pt-6">
        <OfflineSupport />
        <AppHeader />
        <ConnectionNotice />
        <main>{children}</main>
      </div>
      {/* Only what lies in it can be pressed. The page stays usable beside it. */}
      <div
        ref={bottom}
        className="pointer-events-none sticky bottom-0 z-10 flex flex-col items-center gap-2 px-4 pt-2 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-1rem))] *:pointer-events-auto in-data-[keyboard]:hidden [@media(max-height:30rem)]:flex-row [@media(max-height:30rem)]:flex-wrap [@media(max-height:30rem)]:items-end [@media(max-height:30rem)]:justify-center"
      >
        <CookingDock />
        {/* Timers stay, because they have to be stopped from every page. */}
        <div className="contents group-has-data-replaces-navigation/shell:hidden">
          <AppNavigation />
        </div>
      </div>
    </div>
  );
}
