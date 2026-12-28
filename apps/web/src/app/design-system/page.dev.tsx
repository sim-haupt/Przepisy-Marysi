import type { Metadata } from "next";
import { DesignSystemPreview } from "./preview";

export const metadata: Metadata = { title: "System wizualny – Przepisy Marysi" };

/** Only in `pnpm dev`, at /design-system. See pageExtensions in next.config.ts. */
export default function DesignSystemPage() {
  return <DesignSystemPreview />;
}
