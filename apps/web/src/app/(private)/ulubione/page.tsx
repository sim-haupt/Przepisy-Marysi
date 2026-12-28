import type { Metadata } from "next";
import { FavouriteRecipes } from "@/components/recipes/favourite-recipes";

export const metadata: Metadata = { title: "Ulubione" };

export default function FavouritesPage() {
  return <FavouriteRecipes />;
}
