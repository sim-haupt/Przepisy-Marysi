import type { Metadata } from "next";
import { ReviewPage } from "@/components/recipes/import/import-page";

export const metadata: Metadata = { title: "Sprawdź przepis" };

export default function ReviewRecipePage() {
  return <ReviewPage />;
}
