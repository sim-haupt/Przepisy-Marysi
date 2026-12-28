import type { Metadata } from "next";
import { StandalonePage } from "@/components/ui/page";
import { DesignSystemPreview } from "./preview";

export const metadata: Metadata = { title: "System wizualny" };

/** Only in `pnpm dev`, at /design-system. See pageExtensions in next.config.ts. */
export default function DesignSystemPage() {
  return (
    <StandalonePage>
      <DesignSystemPreview />
    </StandalonePage>
  );
}
