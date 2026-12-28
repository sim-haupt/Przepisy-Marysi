import { Outfit } from "next/font/google";

// "latin-ext" contains the Polish letters. The font is downloaded during the build and served
// from our own address, so the browser never contacts Google. It is variable: one file holds
// all weights.
const outfit = Outfit({
  subsets: ["latin", "latin-ext"],
  variable: "--font-outfit",
});

/** Belongs on <html>. */
export const fontVariables = outfit.variable;
