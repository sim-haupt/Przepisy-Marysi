"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/ui/headings";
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
        <main className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-16">
          <PageHeading>Coś poszło nie tak</PageHeading>
          <p className="mt-6 mb-10">Spróbuj otworzyć tę stronę jeszcze raz.</p>
          <Button onClick={() => window.location.reload()}>Spróbuj ponownie</Button>
        </main>
      </body>
    </html>
  );
}
