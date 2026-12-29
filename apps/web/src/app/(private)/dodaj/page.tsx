import type { Metadata } from "next";
import { KeptRecipes, UnfinishedNewRecipe } from "@/components/recipes/form/new-recipe";
import { OpenImports } from "@/components/recipes/import/open-imports";
import { WaitingPhotos } from "@/components/recipes/import/waiting";
import { WaysToAdd } from "@/components/recipes/import/ways-to-add";
import { PageHeading } from "@/components/ui/headings";

export const metadata: Metadata = { title: "Dodaj przepis" };

export default function AddRecipePage() {
  return (
    <div className="@container mx-auto max-w-3xl">
      <PageHeading>Dodaj przepis</PageHeading>
      <div className="mt-5 flex flex-col gap-4">
        <OpenImports />
        <WaitingPhotos />
        <UnfinishedNewRecipe />
        <KeptRecipes />
        <WaysToAdd />
      </div>
    </div>
  );
}
