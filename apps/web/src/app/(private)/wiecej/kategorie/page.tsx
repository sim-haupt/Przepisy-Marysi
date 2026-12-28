import type { Metadata } from "next";
import { UnfinishedPage } from "@/components/shell/unfinished-page";

export const metadata: Metadata = { title: "Kategorie" };

export default function CategoriesPage() {
  return (
    <UnfinishedPage title="Kategorie" back="/wiecej">
      Tutaj zmienisz nazwy kategorii i dodasz własne.
    </UnfinishedPage>
  );
}
