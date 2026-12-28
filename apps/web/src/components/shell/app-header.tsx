"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandName } from "../ui/brand-mark";
import { AppearanceButton } from "./appearance-button";

/** Pages that the navigation leads to and that have no page behind them. */
const TOP_PAGES = ["/", "/dodaj", "/wiecej"];

/** The name of the cookbook. Other pages have a `TopBar` with a way back instead. */
export function AppHeader() {
  const pathname = usePathname();
  if (!TOP_PAGES.includes(pathname)) return null;
  // The name is the main heading of the first page, and only there.
  const Title = pathname === "/" ? "h1" : "p";

  return (
    <header
      className={`mb-4 flex items-center justify-between gap-3 md:mb-5 ${pathname === "/" ? "" : "mx-auto w-full max-w-3xl"}`}
    >
      {/* It stops growing on narrow screens, where it would not fit into a line. */}
      <Title className="min-w-0 text-[min(var(--type-name),6vw)] leading-tight font-medium tracking-tight">
        <Link href="/" className="flex min-h-12 items-center rounded-small">
          <BrandName />
        </Link>
      </Title>
      <AppearanceButton />
    </header>
  );
}
