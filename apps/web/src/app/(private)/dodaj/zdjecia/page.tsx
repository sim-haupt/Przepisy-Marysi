import type { Metadata } from "next";
import { NewRecipePhotos } from "@/components/recipes/form/new-recipe-photos";

export const metadata: Metadata = { title: "Zdjęcia przepisu" };

export default function RecipePhotosPage() {
  return <NewRecipePhotos />;
}
