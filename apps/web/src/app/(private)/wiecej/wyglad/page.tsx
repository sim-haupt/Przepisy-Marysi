import type { Metadata } from "next";
import { DisplaySettings } from "@/components/display-settings";
import { BackButton } from "@/components/shell/back-button";
import { PageHeading } from "@/components/ui/headings";
import { ReadingColumn } from "@/components/ui/page";

export const metadata: Metadata = { title: "Wygląd i wielkość tekstu" };

export default function DisplayPage() {
  return (
    <ReadingColumn>
      <BackButton fallback="/wiecej" />
      <PageHeading>Wygląd i wielkość tekstu</PageHeading>
      <p className="mt-4 mb-8">Zmiany widać od razu. To urządzenie je zapamięta.</p>
      <DisplaySettings />
    </ReadingColumn>
  );
}
