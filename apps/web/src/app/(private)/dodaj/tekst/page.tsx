import type { Metadata } from "next";
import { UnfinishedPage } from "@/components/shell/unfinished-page";

export const metadata: Metadata = { title: "Wklej tekst" };

export default function PasteTextPage() {
  return (
    <UnfinishedPage title="Wklej tekst" back="/dodaj">
      Tutaj wkleisz skopiowany przepis. Na razie możesz wpisać przepis ręcznie.
    </UnfinishedPage>
  );
}
