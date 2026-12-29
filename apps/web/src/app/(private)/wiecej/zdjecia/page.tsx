import type { Metadata } from "next";
import { MissingDishPhotos } from "@/components/photos/missing-dish-photos";
import { TopBar } from "@/components/shell/top-bar";
import { PageHeading } from "@/components/ui/headings";
import { ReadingColumn } from "@/components/ui/page";

export const metadata: Metadata = { title: "Brakujące zdjęcia" };

export default function MissingPhotosPage() {
  return (
    <ReadingColumn>
      <TopBar back="/wiecej" title="Więcej" />
      <PageHeading>Brakujące zdjęcia</PageHeading>
      <p className="mt-4 mb-6">
        Zdjęcia potraw mogą powstać na podstawie składników i sposobu przygotowania.
        Przepisy, które mają już zdjęcie potrawy, zostaną bez zmian.
      </p>
      <MissingDishPhotos />
    </ReadingColumn>
  );
}
