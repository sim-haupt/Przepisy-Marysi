import type { Metadata } from "next";
import { UnfinishedPage } from "@/components/shell/unfinished-page";

export const metadata: Metadata = { title: "Tagi" };

export default function TagsPage() {
  return (
    <UnfinishedPage title="Tagi" back="/wiecej">
      Tutaj zobaczysz i zmienisz swoje tagi.
    </UnfinishedPage>
  );
}
