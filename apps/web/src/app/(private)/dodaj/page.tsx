import type { Metadata } from "next";
import { KeptRecipes, UnfinishedNewRecipe } from "@/components/recipes/form/new-recipe";
import { OpenImports } from "@/components/recipes/import/open-imports";
import { WaitingPhotos } from "@/components/recipes/import/waiting";
import { WaysToAdd } from "@/components/recipes/import/ways-to-add";
import { PageHeader } from "@/components/shell/page-header";

export const metadata: Metadata = { title: "Dodaj przepis" };

export default function AddRecipePage() {
  return (
    <div className="@container mx-auto max-w-3xl">
      <PageHeader title="Dodaj przepis" />
      <div className="flex flex-col gap-4">
        <OpenImports />
        <WaitingPhotos />
        <UnfinishedNewRecipe />
        <KeptRecipes />
        <WaysToAdd />
      </div>
    </div>
  );
}
