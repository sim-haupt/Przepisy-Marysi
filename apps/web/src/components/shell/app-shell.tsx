"use client";

import { type ReactNode, useEffect } from "react";
import { watchKeyboard } from "@/lib/watch-keyboard";
import { AppHeader } from "./app-header";
import { AppNavigation } from "./app-navigation";

/** Surrounds every page of the cookbook. Its widest content is four recipe cards. */
export function AppShell({ children }: { children: ReactNode }) {
  useEffect(() => watchKeyboard(), []);
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="mx-auto w-full max-w-[80rem] grow pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-8 pl-[max(1rem,env(safe-area-inset-left))] md:px-8 md:pt-6">
        <AppHeader />
        <main>{children}</main>
      </div>
      <AppNavigation />
    </div>
  );
}
