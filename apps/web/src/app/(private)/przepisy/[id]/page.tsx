import type { Metadata } from "next";
import { RecipePage } from "@/components/recipes/recipe-page";

// The server does not know the name of the recipe, because pages contain nothing private.
export const metadata: Metadata = { title: "Przepis" };

export default function Page() {
  return <RecipePage />;
}
