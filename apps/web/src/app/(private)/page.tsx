import { Suspense } from "react";
import { RecipeCollection } from "@/components/recipes/recipe-collection";

export default function HomePage() {
  return (
    // The search is part of the address, which only the browser knows.
    <Suspense>
      <RecipeCollection />
    </Suspense>
  );
}
