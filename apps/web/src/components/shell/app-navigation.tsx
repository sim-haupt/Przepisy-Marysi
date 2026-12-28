"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
 * Where the user is has a light pill with a label, and the others are only pictures. With larger text, all four show
 * their labels below the icons, because someone who chose it reads rather than guesses.
 */
const ITEM =
  "flex h-12 min-w-12 md:h-13 md:min-w-14 items-center justify-center rounded-full transition-[background-color,color,padding] duration-200 focus-visible:outline-offset-0 focus-visible:outline-navigation-text forced-colors:border-2 large-text:h-full large-text:flex-col large-text:gap-0.5 large-text:rounded-tile large-text:px-1 large-text:py-2";
const ACTIVE =
  "bg-navigation-active px-3.5 text-navigation-active-text min-[22.5rem]:px-5 md:px-7 forced-colors:underline";
const INACTIVE = "text-navigation-text hover:bg-navigation-hover";

/* Its width changes smoothly, and screen readers always find it. */
const LABEL =
  "grid text-[min(1rem,4.4vw)] leading-tight transition-[grid-template-columns] duration-200 large-text:grid-cols-[1fr] large-text:text-center";

export function AppNavigation() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Główna nawigacja"
      // Beside a timer, on a phone that lies on its side, the timer gives way and not the labels.
      className="w-full max-w-md [@media(max-height:30rem)]:min-w-max [@media(max-height:30rem)]:flex-[1_1_0%]"
    >
      <ul className="flex justify-between gap-1 rounded-full bg-navigation p-1.5 shadow-floating min-[22.5rem]:px-3 large-text:rounded-card large-text:px-1.5">
        {DESTINATIONS.map(({ href, label, icon, section }) => {
          const isHere = pathname === href;
          const isActive = isHere || Boolean(section && pathname.startsWith(section));
          return (
            <li
              key={href}
              className="large-text:min-w-0 large-text:flex-1 [@media(max-height:30rem)]:large-text:flex-auto"
            >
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
