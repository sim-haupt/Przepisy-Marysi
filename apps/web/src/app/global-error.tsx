"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/ui/headings";
import { StandalonePage } from "@/components/ui/page";
import { applyDisplayPreferences } from "@/lib/apply-display-preferences";
import { fontVariables } from "@/lib/fonts";
import "./globals.css";

/** Shown when the layout itself fails, so it has to bring its own <html>. */
export default function GlobalErrorPage() {
  useEffect(() => applyDisplayPreferences(), []);

  return (
    <html lang="pl" className={fontVariables} suppressHydrationWarning>
      <body>
        <title>Przepisy Marysi</title>
        <StandalonePage>
          <PageHeading>Coś poszło nie tak</PageHeading>
          <p className="mt-6 mb-10">Spróbuj otworzyć tę stronę jeszcze raz.</p>
          <Button onClick={() => window.location.reload()}>Spróbuj ponownie</Button>
        </StandalonePage>
      </body>
    </html>
  );
}
