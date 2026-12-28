import type { Metadata } from "next";
import { RestoreBackup } from "@/components/backup/restore-backup";
import { TopBar } from "@/components/shell/top-bar";
import { PageHeading } from "@/components/ui/headings";
import { ReadingColumn } from "@/components/ui/page";

export const metadata: Metadata = { title: "Przywróć przepisy z kopii" };

export default function RestorePage() {
  return (
    <ReadingColumn>
      <TopBar back="/wiecej/kopia-zapasowa" title="Kopia zapasowa" />
      <PageHeading>Przywróć przepisy z kopii</PageHeading>
      <p className="mt-4 mb-6">
        Przepisy, które są już w książce, zostaną bez zmian. Żaden nie zostanie nadpisany.
      </p>
      <RestoreBackup />
    </ReadingColumn>
  );
}
