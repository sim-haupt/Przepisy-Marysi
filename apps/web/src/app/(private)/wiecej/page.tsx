import type { Metadata } from "next";
import Link from "next/link";
import { PageHeading } from "@/components/ui/headings";
import { Icon, type IconName } from "@/components/ui/icon";
import { ReadingColumn } from "@/components/ui/page";

export const metadata: Metadata = { title: "Więcej" };

/** Remove `isUnfinished` in the phase that builds the page. */
const PAGES: { href: string; label: string; icon: IconName; isUnfinished?: boolean }[] = [
  { href: "/wiecej/kategorie", label: "Kategorie", icon: "category" },
  { href: "/wiecej/tagi", label: "Tagi", icon: "tag" },
  { href: "/wiecej/wyglad", label: "Wygląd i wielkość tekstu", icon: "text-size" },
  {
    href: "/wiecej/bez-internetu",
    label: "Przepisy bez internetu",
    icon: "offline",
  },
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
      <ul className="mt-5 divide-y divide-divider overflow-hidden rounded-card surface-card">
        {PAGES.map(({ href, label, icon, isUnfinished }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex min-h-16 items-center gap-4 px-5 py-3 transition-colors hover:bg-surface-card-hover focus-visible:-outline-offset-3"
            >
              <span className="text-accent-text">
                <Icon name={icon} />
              </span>
              <span className="min-w-0 grow">
                <span className="block">{label}</span>
                {isUnfinished && (
                  <span className="block text-small text-ink-secondary">
                    Jeszcze niegotowe
                  </span>
                )}
              </span>
              <span className="text-ink-muted">
                <Icon name="open" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </ReadingColumn>
  );
}
