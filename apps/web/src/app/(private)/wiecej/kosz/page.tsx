import type { Metadata } from "next";
import { UnfinishedPage } from "@/components/shell/unfinished-page";

export const metadata: Metadata = { title: "Kosz" };

export default function TrashPage() {
  return (
    <UnfinishedPage title="Kosz" back="/wiecej">
      Tutaj znajdziesz usunięte przepisy. Przez 30 dni będzie można je przywrócić.
    </UnfinishedPage>
  );
}
