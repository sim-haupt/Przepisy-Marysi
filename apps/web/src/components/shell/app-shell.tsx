import type { ReactNode } from "react";
import { AppHeader } from "./app-header";
import { AppNavigation } from "./app-navigation";

/** Surrounds every page of the cookbook. Its widest content is four recipe cards. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-[78rem] grow pt-4 pr-[max(1.25rem,env(safe-area-inset-right))] pb-12 pl-[max(1.25rem,env(safe-area-inset-left))] sm:px-8">
        {children}
      </main>
      <AppNavigation />
    </div>
  );
}
