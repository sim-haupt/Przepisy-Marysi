import type { Metadata } from "next";
import Link from "next/link";
import { UnfinishedNewRecipe } from "@/components/recipes/form/new-recipe";
import { PageHeading } from "@/components/ui/headings";
import { Icon, type IconName } from "@/components/ui/icon";
import { ReadingColumn } from "@/components/ui/page";

export const metadata: Metadata = { title: "Dodaj przepis" };

/** Remove `isUnfinished` in the phase that builds the way of adding. */
const WAYS: {
  href: string;
  label: string;
  description: string;
  icon: IconName;
  isUnfinished?: boolean;
}[] = [
  {
    href: "/dodaj/zdjecie",
    label: "Zrób zdjęcie",
    description: "Zrób zdjęcie przepisu z zeszytu lub książki.",
    icon: "camera",
    isUnfinished: true,
  },
  {
    href: "/dodaj/zdjecia",
    label: "Wybierz zdjęcia",
    description: "Wybierz jedno lub kilka zdjęć z telefonu.",
    icon: "photos",
    isUnfinished: true,
  },
  {
    href: "/dodaj/tekst",
    label: "Wklej tekst",
    description: "Wklej skopiowany przepis.",
    icon: "paste",
    isUnfinished: true,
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
    <ReadingColumn>
      <PageHeading>Dodaj przepis</PageHeading>
      <div className="mt-6 flex flex-col gap-6">
        <UnfinishedNewRecipe />
        <ul className="flex flex-col gap-4">
          {WAYS.map(({ href, label, description, icon, isUnfinished }) => (
            <li key={href}>
              <Link
                href={href}
                className="flex min-h-24 items-center gap-5 rounded-control border border-border bg-surface p-5 transition-colors hover:bg-soft"
              >
                <span className="text-primary">
                  <Icon name={icon} size="large" />
                </span>
                <span className="min-w-0 grow">
                  <span className="block font-heading text-recipe font-semibold">
                    {label}
                  </span>
                  <span className="block">{description}</span>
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
      </div>
    </ReadingColumn>
  );
}
