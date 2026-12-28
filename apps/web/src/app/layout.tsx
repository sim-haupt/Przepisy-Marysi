import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { displayPreferencesScript } from "@/lib/apply-display-preferences";
import { fontVariables } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Przepisy Marysi", template: "%s – Przepisy Marysi" },
  description: "Domowa książka kucharska",
  // A private cookbook must not appear in search engines.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // The page reaches behind the rounded corners of a phone. The shell keeps its distance.
  viewportFit: "cover",
  // Where the browser can do it, the keyboard makes the page lower and does not cover it.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The script below changes attributes of <html> before React starts.
    <html lang="pl" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: displayPreferencesScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
