"use client";

import { Button } from "@/components/button";
import "./globals.css";

/** Shown when the layout itself fails, so it has to bring its own <html>. */
export default function GlobalErrorPage() {
  return (
    <html lang="pl">
      <body>
        <title>Przepisy Marysi</title>
        <main className="mx-auto max-w-2xl px-6 py-16">
          <h1 className="font-heading text-4xl">Coś poszło nie tak</h1>
          <p className="mt-6 mb-10">Spróbuj otworzyć tę stronę jeszcze raz.</p>
          <Button onClick={() => window.location.reload()}>Spróbuj ponownie</Button>
        </main>
      </body>
    </html>
  );
}
