import type { Metadata } from "next";
import Link from "next/link";
import { PageHeading } from "@/components/ui/headings";
import { Icon, type IconName } from "@/components/ui/icon";
import { ReadingColumn } from "@/components/ui/page";

export const metadata: Metadata = { title: "Więcej" };

/** Remove `isUnfinished` in the phase that builds the page. */
const PAGES: { href: string; label: string; icon: IconName; isUnfinished?: boolean }[] = [
  { href: "/wiecej/kategorie", label: "Kategorie", icon: "category", isUnfinished: true },
  { href: "/wiecej/tagi", label: "Tagi", icon: "tag", isUnfinished: true },
  { href: "/wiecej/wyglad", label: "Wygląd i wielkość tekstu", icon: "text-size" },
  { href: "/wiecej/kosz", label: "Kosz", icon: "delete", isUnfinished: true },
  {
    href: "/wiecej/kopia-zapasowa",
    label: "Kopia zapasowa",
    icon: "backup",
    isUnfinished: true,
  },
];

export default function MorePage() {
  return (
    <ReadingColumn>
      <PageHeading>Więcej</PageHeading>
      <ul className="mt-6 divide-y divide-border overflow-hidden rounded-control border border-border bg-surface">
        {PAGES.map(({ href, label, icon, isUnfinished }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex min-h-18 items-center gap-4 px-5 py-4 transition-colors hover:bg-soft focus-visible:-outline-offset-3"
            >
              <span className="text-primary">
                <Icon name={icon} size="large" />
              </span>
              <span className="min-w-0 grow">
                <span className="block font-bold">{label}</span>
                {isUnfinished && (
                  <span className="block text-secondary text-text-secondary">
                    Jeszcze niegotowe
                  </span>
                )}
              </span>
              <Icon name="open" />
            </Link>
          </li>
        ))}
      </ul>
    </ReadingColumn>
  );
}
