"use client";

import { useRef } from "react";
import { ALL_RECIPES, useFavourite } from "@/lib/recipes";
import { ButtonLink } from "../ui/button";
import { EmptyState } from "../ui/feedback";
import { PageHeading } from "../ui/headings";
import { useToast } from "../ui/toast";
import { RecipeList } from "./recipe-list";

const FAVOURITES = { ...ALL_RECIPES, onlyFavourites: true };

export function FavouriteRecipes() {
  const showToast = useToast();
  const { toggle } = useFavourite();
  const heading = useRef<HTMLDivElement>(null);

  return (
    <>
      <div ref={heading} tabIndex={-1} className="mb-6 outline-none">
        <PageHeading>Ulubione</PageHeading>
      </div>
      <RecipeList
        selection={FAVOURITES}
        onFavouriteSaved={(recipe) => {
          if (recipe.isFavourite) return;
          // The card with the focused button is about to leave.
          heading.current?.focus({ preventScroll: true });
          showToast({
            message: `„${recipe.name}” nie jest już w ulubionych.`,
            action: { label: "Cofnij", onPress: () => toggle(recipe) },
          });
        }}
        empty={
          <EmptyState
            title="Nie masz jeszcze ulubionych przepisów."
            action={
              <ButtonLink variant="secondary" icon="recipe" href="/">
                Zobacz przepisy
              </ButtonLink>
            }
          >
            Dotknij serduszka przy przepisie, aby dodać go do ulubionych.
          </EmptyState>
        }
      />
    </>
  );
}
