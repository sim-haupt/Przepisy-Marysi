import type { Metadata } from "next";
import { ImportPage } from "@/components/recipes/import/import-page";

export const metadata: Metadata = { title: "Odczytany przepis" };

export default function RecognitionPage() {
  return <ImportPage />;
}
