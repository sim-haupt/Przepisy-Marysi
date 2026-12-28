import type { Metadata } from "next";
import { NewRecipePhotos } from "@/components/recipes/form/new-recipe-photos";

export const metadata: Metadata = { title: "Zrób zdjęcie" };

export default function TakePhotoPage() {
  return <NewRecipePhotos title="Zrób zdjęcie" first="camera" />;
}
