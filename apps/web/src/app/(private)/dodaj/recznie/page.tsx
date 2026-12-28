import type { Metadata } from "next";
import { Suspense } from "react";
import { NewRecipe } from "@/components/recipes/form/new-recipe";

export const metadata: Metadata = { title: "Nowy przepis" };

export default function NewRecipePage() {
  return (
    <Suspense>
      <NewRecipe />
    </Suspense>
  );
}
