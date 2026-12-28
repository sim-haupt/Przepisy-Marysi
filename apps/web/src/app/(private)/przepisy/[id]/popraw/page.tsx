import type { Metadata } from "next";
import { Suspense } from "react";
import { EditRecipe } from "@/components/recipes/form/edit-recipe";

export const metadata: Metadata = { title: "Popraw przepis" };

export default function EditRecipePage() {
  return (
    <Suspense>
      <EditRecipe />
    </Suspense>
  );
}
