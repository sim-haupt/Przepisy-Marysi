import type { Metadata } from "next";
import { DownloadBackup } from "@/components/backup/download-backup";
import { TopBar } from "@/components/shell/top-bar";
import { ButtonLink } from "@/components/ui/button";
import { PageHeading } from "@/components/ui/headings";
import { ReadingColumn } from "@/components/ui/page";

export const metadata: Metadata = { title: "Kopia zapasowa" };

export default function BackupPage() {
  return (
    <ReadingColumn>
      <TopBar back="/wiecej" title="Więcej" />
      <PageHeading>Kopia zapasowa</PageHeading>
      <p className="mt-4 mb-6">
        Kopia to jeden plik ze wszystkimi przepisami, notatkami i zdjęciami. Możesz go
        przechować na komputerze i czytać także bez tej książki.
      </p>
      <DownloadBackup />
      <section aria-labelledby="restore" className="mt-10 flex flex-col gap-4">
        <h2 id="restore" className="text-section">
          Masz już plik z kopią?
        </h2>
        <p>Możesz odzyskać z niego przepisy, których brakuje w książce.</p>
        <div>
          <ButtonLink
            variant="secondary"
            icon="restore"
            href="/wiecej/kopia-zapasowa/przywroc"
          >
            Przywróć przepisy z kopii
          </ButtonLink>
        </div>
      </section>
    </ReadingColumn>
  );
}
