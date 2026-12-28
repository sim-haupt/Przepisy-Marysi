import type { Metadata } from "next";
import { LabelManager } from "@/components/labels/label-manager";

export const metadata: Metadata = { title: "Tagi" };

export default function TagsPage() {
  return <LabelManager kind="tag" />;
}
