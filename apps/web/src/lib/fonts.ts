import { Atkinson_Hyperlegible, Lora } from "next/font/google";

// "latin-ext" contains the Polish letters. The fonts are downloaded during the build and
// served from our own address, so the browser never contacts Google.
const lora = Lora({
  subsets: ["latin", "latin-ext"],
  variable: "--font-lora",
});

const atkinson = Atkinson_Hyperlegible({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
  variable: "--font-atkinson",
});

/** Belongs on <html>. */
export const fontVariables = `${lora.variable} ${atkinson.variable}`;
