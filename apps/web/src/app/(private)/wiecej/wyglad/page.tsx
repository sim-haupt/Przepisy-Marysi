import type { Metadata } from "next";
import { DisplaySettings } from "@/components/display-settings";
import { TopBar } from "@/components/shell/top-bar";
import { PageHeading } from "@/components/ui/headings";
import { ReadingColumn } from "@/components/ui/page";

export const metadata: Metadata = { title: "Wygląd i wielkość tekstu" };

export default function DisplayPage() {
  return (
    <ReadingColumn>
      <TopBar back="/wiecej" title="Więcej" />
      <PageHeading>Wygląd i wielkość tekstu</PageHeading>
      <p className="mt-4 mb-8">Zmiany widać od razu. To urządzenie je zapamięta.</p>
      <DisplaySettings />
    </ReadingColumn>
  );
}
