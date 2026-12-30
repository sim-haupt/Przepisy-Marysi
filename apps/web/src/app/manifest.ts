import type { MetadataRoute } from "next";

/**
 * Without it, an icon on the home screen of an iPhone or iPad would be only a bookmark, and those may
 * not show notifications. The app never asks anybody to install it.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Przepisy Marysi",
    short_name: "Przepisy",
    description: "Domowa książka kucharska",
    lang: "pl",
    start_url: "/",
    display: "standalone",
    // The background of the default colour theme. It shows only while the app starts.
    background_color: "#f9f9f9",
    theme_color: "#f9f9f9",
    icons: [{ src: "/icon.png", sizes: "192x192", type: "image/png" }],
  };
}
