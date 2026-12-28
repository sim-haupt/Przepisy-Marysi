import type { Metadata } from "next";
import { UnfinishedPage } from "@/components/shell/unfinished-page";

export const metadata: Metadata = { title: "Dodaj przepis" };

export default function AddRecipePage() {
  return (
    <UnfinishedPage title="Dodaj przepis">
      Tutaj wpiszesz przepis ręcznie albo zrobisz zdjęcie przepisu z zeszytu.
    </UnfinishedPage>
  );
}
