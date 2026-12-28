import type { Metadata } from "next";
import { LabelManager } from "@/components/labels/label-manager";

export const metadata: Metadata = { title: "Kategorie" };

export default function CategoriesPage() {
  return <LabelManager kind="category" />;
}
