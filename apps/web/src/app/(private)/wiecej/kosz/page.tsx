import type { Metadata } from "next";
import { TopBar } from "@/components/shell/top-bar";
import { Trash } from "@/components/trash";
import { ReadingColumn } from "@/components/ui/page";

export const metadata: Metadata = { title: "Kosz" };

export default function TrashPage() {
  return (
    <ReadingColumn>
      <TopBar back="/wiecej" title="Więcej" />
      <Trash />
    </ReadingColumn>
  );
}
