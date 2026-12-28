import type { Metadata } from "next";
import { UnfinishedPage } from "@/components/shell/unfinished-page";

export const metadata: Metadata = { title: "Zrób zdjęcie" };

export default function TakePhotoPage() {
  return (
    <UnfinishedPage title="Zrób zdjęcie" back="/dodaj">
      Tutaj zrobisz zdjęcie przepisu z zeszytu lub książki. Na razie możesz wpisać przepis
      ręcznie.
    </UnfinishedPage>
  );
}
