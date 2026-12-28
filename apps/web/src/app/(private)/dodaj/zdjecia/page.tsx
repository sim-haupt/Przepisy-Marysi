import type { Metadata } from "next";
import { UnfinishedPage } from "@/components/shell/unfinished-page";

export const metadata: Metadata = { title: "Wybierz zdjęcia" };

export default function ChoosePhotosPage() {
  return (
    <UnfinishedPage title="Wybierz zdjęcia" back="/dodaj">
      Tutaj wybierzesz jedno lub kilka zdjęć z telefonu. Na razie możesz wpisać przepis
      ręcznie.
    </UnfinishedPage>
  );
}
