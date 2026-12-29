"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Greeting } from "../ui/brand-mark";
import { AppearanceButton } from "./appearance-button";

/** The greeting on the first page. Other pages have a `PageHeader` or a `TopBar` with a way back. */
export function AppHeader() {
  if (usePathname() !== "/") return null;

  return (
    <header className="mb-4 flex items-center justify-between gap-3 md:mb-5">
      <Link href="/" className="min-w-0 rounded-small">
        <Greeting />
      </Link>
      <AppearanceButton />
    </header>
  );
}
