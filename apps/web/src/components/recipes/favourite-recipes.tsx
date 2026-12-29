"use client";

import { useRef } from "react";
import { ALL_RECIPES, useFavourite } from "@/lib/recipes";
import { AppearanceButton } from "../shell/appearance-button";
import { TopBar } from "../shell/top-bar";
import { ButtonLink, RoundLink } from "../ui/button";
import { EmptyState } from "../ui/feedback";
import { PageHeading } from "../ui/headings";
import { useToast } from "../ui/toast";
import { RecipeList } from "./recipe-list";
import { SEARCH_PATH } from "./recipe-search";

const FAVOURITES = { ...ALL_RECIPES, onlyFavourites: true };

export function FavouriteRecipes() {
  const showToast = useToast();
  const { toggle } = useFavourite();
  const heading = useRef<HTMLDivElement>(null);

  return (
    <div className="@container">
      <TopBar back="/">
        <RoundLink href={SEARCH_PATH} label="Szukaj przepisu" icon="search" />
        <AppearanceButton />
      </TopBar>
      <div ref={heading} tabIndex={-1} className="mb-5 outline-none">
        <PageHeading>Ulubione przepisy</PageHeading>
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
    </div>
  );
}
