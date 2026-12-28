import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { displayPreferencesScript } from "@/lib/apply-display-preferences";
import { fontVariables } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Przepisy Marysi",
  description: "Domowa książka kucharska",
  // A private cookbook must not appear in search engines.
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The script below changes attributes of <html> before React starts.
    <html lang="pl" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: displayPreferencesScript }} />
      </head>
      <body>
        <Providers>
          <main className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-16">
            {children}
          </main>
        </Providers>
      </body>
    </html>
  );
}
