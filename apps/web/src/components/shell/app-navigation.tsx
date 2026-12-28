"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMeasuredHeight } from "@/lib/use-measured-height";
import { Icon, type IconName } from "../ui/icon";

const DESTINATIONS: {
  href: string;
  label: string;
  icon: IconName;
  /** Pages that belong to this destination besides its own. */
  section?: string;
}[] = [
  { href: "/", label: "Przepisy", icon: "recipe", section: "/przepisy/" },
  { href: "/ulubione", label: "Ulubione", icon: "favourite" },
  { href: "/dodaj", label: "Dodaj", icon: "add", section: "/dodaj/" },
  { href: "/wiecej", label: "Więcej", icon: "more", section: "/wiecej/" },
];

/*
 * Where the user is has a label, and the others are round. With larger text, all four show
 * their labels below the icons, because someone who chose it reads rather than guesses.
 */
const ITEM =
  "flex h-12 min-w-12 md:h-13 md:min-w-13 items-center justify-center rounded-full transition-[background-color,color,padding] duration-[220ms] focus-visible:outline-offset-0 focus-visible:outline-navigation-text forced-colors:border-2 large-text:h-full large-text:flex-col large-text:gap-0.5 large-text:rounded-tile large-text:px-1 large-text:py-2";
const ACTIVE =
  "bg-navigation-active px-3.5 text-navigation-text min-[22.5rem]:px-5 md:px-7 forced-colors:underline";
const INACTIVE =
  "bg-navigation-inactive text-navigation-icon hover:brightness-90 large-text:bg-transparent large-text:text-navigation-text";

/* Its width changes smoothly, and screen readers always find it. */
const LABEL =
  "grid text-[min(1rem,4.4vw)] leading-tight transition-[grid-template-columns] duration-[220ms] large-text:grid-cols-[1fr] large-text:text-center";

export function AppNavigation() {
  const pathname = usePathname();
  // Notifications and the scroll position of a focused control keep clear of the bar.
  const bar = useMeasuredHeight<HTMLElement>("--navigation-height");

  return (
    // Only the capsule can be pressed. The page stays usable beside it.
    <nav
      ref={bar}
      aria-label="Główna nawigacja"
      className="pointer-events-none sticky bottom-0 z-10 flex justify-center px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] in-data-[keyboard]:hidden"
    >
      <ul className="pointer-events-auto flex gap-1 rounded-full bg-navigation p-1.5 shadow-floating min-[22.5rem]:gap-2 md:gap-3 md:p-2 large-text:w-full large-text:max-w-md large-text:gap-1 large-text:rounded-card">
        {DESTINATIONS.map(({ href, label, icon, section }) => {
          const isHere = pathname === href;
          const isActive = isHere || Boolean(section && pathname.startsWith(section));
          return (
            <li key={href} className="large-text:min-w-0 large-text:flex-1">
              <Link
                href={href}
                title={isActive ? undefined : label}
                aria-current={isHere ? "page" : isActive ? "true" : undefined}
                className={`${ITEM} ${isActive ? ACTIVE : INACTIVE}`}
              >
                <Icon name={icon} />
                <span
                  className={`${LABEL} ${isActive ? "grid-cols-[1fr]" : "grid-cols-[0fr]"}`}
                >
                  <span
                    data-label
                    className={`overflow-hidden whitespace-nowrap large-text:pl-0 ${isActive ? "pl-2" : ""}`}
                  >
                    {label}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
