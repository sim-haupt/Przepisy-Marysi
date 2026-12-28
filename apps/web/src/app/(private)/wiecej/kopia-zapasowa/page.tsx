import type { Metadata } from "next";
import { UnfinishedPage } from "@/components/shell/unfinished-page";

export const metadata: Metadata = { title: "Kopia zapasowa" };

export default function BackupPage() {
  return (
    <UnfinishedPage title="Kopia zapasowa" back="/wiecej">
      Tutaj zapiszesz kopię wszystkich przepisów.
    </UnfinishedPage>
  );
}
