"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Greeting } from "../ui/brand-mark";
import { AppearanceButton } from "./appearance-button";

/** Pages that the navigation leads to and that have no page behind them. */
const TOP_PAGES = ["/", "/dodaj", "/wiecej"];

/** The greeting. Other pages have a `TopBar` with a way back instead. */
export function AppHeader() {
  const pathname = usePathname();
  if (!TOP_PAGES.includes(pathname)) return null;
  const isFirstPage = pathname === "/";

  return (
    <header
      className={`mb-4 flex items-center justify-between gap-3 md:mb-5 ${isFirstPage ? "" : "mx-auto w-full max-w-3xl"}`}
    >
      <Link href="/" className="min-w-0 rounded-small">
        {/* The other pages have a main heading of their own. */}
        <Greeting isHeading={isFirstPage} />
      </Link>
      <AppearanceButton />
    </header>
  );
}
