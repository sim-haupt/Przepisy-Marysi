import type { Metadata } from "next";
import { OfflineStatus } from "@/components/offline-status";
import { TopBar } from "@/components/shell/top-bar";
import { PageHeading } from "@/components/ui/headings";
import { ReadingColumn } from "@/components/ui/page";

export const metadata: Metadata = { title: "Przepisy bez internetu" };

export default function OfflinePage() {
  return (
    <ReadingColumn>
      <TopBar back="/wiecej" title="Więcej" />
      <PageHeading>Przepisy bez internetu</PageHeading>
      <p className="mt-4 mb-6">
        Książka sama zapisuje przepisy na tym urządzeniu. Możesz je czytać także wtedy,
        gdy nie ma internetu.
      </p>
      <OfflineStatus />
    </ReadingColumn>
  );
}
