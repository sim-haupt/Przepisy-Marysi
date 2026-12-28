import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
// Imported for its check: a missing or wrong setting stops the build.
import "@/env";
import "./globals.css";

export const metadata: Metadata = {
  title: "Przepisy Marysi",
  description: "Domowa książka kucharska",
  // A private cookbook must not appear in search engines.
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl">
      <body>
        <Providers>
          <main className="mx-auto max-w-2xl px-6 py-16">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
