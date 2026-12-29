"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandName, Greeting } from "../ui/brand-mark";
import { AppearanceButton } from "./appearance-button";

/** Pages that the navigation leads to and that have no page behind them. */
const TOP_PAGES = ["/", "/dodaj", "/wiecej"];

/** A greeting on the first page, and the name of the cookbook on the others here. Other pages have a `TopBar` with a way back instead. */
export function AppHeader() {
  const pathname = usePathname();
  if (!TOP_PAGES.includes(pathname)) return null;
  const isFirstPage = pathname === "/";

  return (
    <header
      className={`mb-4 flex items-center justify-between gap-3 md:mb-5 ${isFirstPage ? "" : "mx-auto w-full max-w-3xl"}`}
    >
      {isFirstPage ? (
        <Link href="/" className="min-w-0 rounded-small">
          <Greeting />
        </Link>
      ) : (
        // It stops growing on narrow screens, where it would not fit into a line.
        <p className="min-w-0 text-[min(var(--type-name),6vw)] leading-tight font-medium tracking-tight">
          <Link href="/" className="flex min-h-12 items-center rounded-small">
            <BrandName />
          </Link>
        </p>
      )}
      <AppearanceButton />
    </header>
  );
}
