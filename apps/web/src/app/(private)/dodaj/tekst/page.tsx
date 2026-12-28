import type { Metadata } from "next";
import { PasteText } from "@/components/recipes/import/paste-text";

export const metadata: Metadata = { title: "Wklej tekst" };

export default function PasteTextPage() {
  return <PasteText />;
}
