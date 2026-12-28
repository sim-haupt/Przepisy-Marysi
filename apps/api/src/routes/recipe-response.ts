import type { Media, Recipe } from "@przepisy/database";
import type { RecipeDetails, RecipeSummary } from "@przepisy/shared";
import { toPhoto } from "../photos/photo-response";

/* What the web app learns about a recipe. */

export function toDetails(recipe: Recipe): RecipeDetails {
  return {
    ...toSummary(recipe),
    version: recipe.version,
    categoryIds: recipe.categories.map((category) => category.id),
    tags: recipe.tags.map((tag) => tag.name),
    ingredientGroups: recipe.ingredientGroups,
    steps: recipe.steps,
    tips: recipe.tips.map((tip) => tip.text),
    personalNotes: recipe.personalNotes,
    originalPhotos: recipe.originalPhotos.map(toPhoto),
  };
}

export function toSummary(recipe: {
  id: string;
  name: string | null;
  isFavourite: boolean;
  categories: { name: string }[];
  dishPhoto: Media | null;
}): RecipeSummary {
  return {
    id: recipe.id,
    // Only drafts can lack a name.
    name: recipe.name ?? "",
    isFavourite: recipe.isFavourite,
    categories: recipe.categories.map((category) => category.name),
    dishPhoto: recipe.dishPhoto && toPhoto(recipe.dishPhoto),
  };
}
