"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon, type IconName } from "../ui/icon";

const DESTINATIONS: {
  href: string;
  label: string;
  icon: IconName;
  /** Pages that belong to this destination besides its own. */
  section?: string;
  prominent?: boolean;
}[] = [
  { href: "/", label: "Przepisy", icon: "recipe", section: "/przepisy/" },
  { href: "/ulubione", label: "Ulubione", icon: "favourite" },
  { href: "/dodaj", label: "Dodaj przepis", icon: "add", prominent: true },
  { href: "/wiecej", label: "Więcej", icon: "more", section: "/wiecej/" },
];

/*
 * Four columns must fit on a phone 320 px wide, also with the largest text. The labels
 * therefore stop growing on narrow screens, but they never get smaller than 17 px there.
 */
const LABEL = "text-[min(1.0625rem,5.3125vw)] leading-tight font-bold";

const ITEM =
  "flex min-h-16 flex-auto flex-col items-center justify-center gap-1 rounded-control px-1 py-2 text-center transition-colors focus-visible:-outline-offset-3 @min-[46rem]:min-h-14 @min-[46rem]:flex-none @min-[46rem]:flex-row @min-[46rem]:gap-3 @min-[46rem]:px-6";

/** The main destinations, at the bottom of the screen on every device. */
export function AppNavigation() {
  const pathname = usePathname();
  const bar = useRef<HTMLElement>(null);

  // Notifications and the scroll position of a focused control keep clear of the bar.
  useEffect(() => {
    const root = document.documentElement;
    const observer = new ResizeObserver(([entry]) => {
      const height = entry?.borderBoxSize[0]?.blockSize ?? 0;
      root.style.setProperty("--navigation-height", `${height}px`);
    });
    if (bar.current) observer.observe(bar.current);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--navigation-height");
    };
  }, []);

  return (
    <nav
      ref={bar}
      aria-label="Główna nawigacja"
      className="@container sticky bottom-0 z-10 border-t border-border bg-surface pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
    >
      <ul className="mx-auto flex max-w-xl justify-center gap-1 px-1.5 py-1.5 @min-[46rem]:max-w-none @min-[46rem]:gap-3">
        {DESTINATIONS.map(({ href, label, icon, section, prominent }) => {
          const isHere = pathname === href;
          const isActive = isHere || (section && pathname.startsWith(section));
          const colours = prominent
            ? `bg-primary text-on-primary hover:bg-primary-hover focus-visible:outline-on-primary forced-colors:border-2 ${isActive ? "underline decoration-2 underline-offset-4" : ""}`
            : isActive
              ? "bg-soft text-primary forced-colors:border-2"
              : "text-text-secondary hover:bg-soft";
          return (
            <li key={href} className="flex flex-auto @min-[46rem]:flex-none">
              <Link
                href={href}
                aria-current={isHere ? "page" : isActive ? "true" : undefined}
                className={`${ITEM} ${colours}`}
              >
                <Icon
                  name={icon}
                  size="large"
                  filled={icon === "favourite" && Boolean(isActive)}
                />
                <span className={LABEL}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
