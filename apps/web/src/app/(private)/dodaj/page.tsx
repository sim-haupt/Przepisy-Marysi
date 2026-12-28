import type { Metadata } from "next";
import Link from "next/link";
import { KeptRecipes, UnfinishedNewRecipe } from "@/components/recipes/form/new-recipe";
import { OpenImports } from "@/components/recipes/import/open-imports";
import { WaitingNote } from "@/components/recipes/import/waiting-note";
import { OnlineOnlyNote } from "@/components/shell/connection-notice";
import { PageHeading } from "@/components/ui/headings";
import { Icon, type IconName } from "@/components/ui/icon";

export const metadata: Metadata = { title: "Dodaj przepis" };

const WAYS: {
  href: string;
  label: string;
  description: string;
  icon: IconName;
  /** Material that was not sent yet waits on this page. */
  waiting?: "photos" | "text";
  /** The AI reads it, on the server. */
  isOnlineOnly?: boolean;
}[] = [
  {
    href: "/dodaj/zdjecie",
    label: "Zrób zdjęcie",
    description: "Zrób zdjęcie przepisu z zeszytu lub książki.",
    icon: "camera",
    isOnlineOnly: true,
  },
  {
    href: "/dodaj/zdjecia",
    label: "Wybierz zdjęcia",
    description: "Wybierz jedno lub kilka zdjęć z telefonu.",
    icon: "photos",
    waiting: "photos",
    isOnlineOnly: true,
  },
  {
    href: "/dodaj/tekst",
    label: "Wklej tekst",
    description: "Wklej skopiowany przepis.",
    icon: "paste",
    waiting: "text",
    isOnlineOnly: true,
  },
  {
    href: "/dodaj/recznie",
    label: "Wpisz ręcznie",
    description: "Dodaj przepis samodzielnie.",
    icon: "write",
  },
];

export default function AddRecipePage() {
  return (
    <div className="@container mx-auto max-w-3xl">
      <PageHeading>Dodaj przepis</PageHeading>
      <div className="mt-5 flex flex-col gap-4">
        <OpenImports />
        <UnfinishedNewRecipe />
        <KeptRecipes />
        <ul className="grid grid-cols-1 gap-3 @min-[40rem]:grid-cols-2 @min-[40rem]:gap-4">
          {WAYS.map(({ href, label, description, icon, waiting, isOnlineOnly }) => (
            <li key={href}>
              <Link
                href={href}
                className="flex h-full items-center gap-4 rounded-card surface-card p-4 transition-colors hover:bg-surface-card-hover active:bg-surface-card-hover @min-[40rem]:flex-col @min-[40rem]:items-start @min-[40rem]:p-6"
              >
                <span className="flex size-13 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text">
                  <Icon name={icon} size="large" />
                </span>
                <span className="min-w-0 grow">
                  <span className="block text-card font-medium">{label}</span>
                  <span className="block text-small text-ink-secondary">
                    {description}
                  </span>
                  {waiting && <WaitingNote kind={waiting} />}
                  {isOnlineOnly && <OnlineOnlyNote />}
                </span>
                <span className="text-ink-muted @max-[15rem]:hidden @min-[40rem]:hidden">
                  <Icon name="open" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
