import type { Metadata } from "next";
import { NewRecipePhotos } from "@/components/recipes/form/new-recipe-photos";

export const metadata: Metadata = { title: "Wybierz zdjęcia" };

export default function ChoosePhotosPage() {
  return <NewRecipePhotos title="Wybierz zdjęcia" first="gallery" />;
}
