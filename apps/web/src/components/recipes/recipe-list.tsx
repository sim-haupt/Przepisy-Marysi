"use client";

import type { RecipeSummary } from "@przepisy/shared";
import { type ReactNode, useEffect, useRef } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { photoSources } from "@/lib/photos";
import { readKeptRecipes, useDrafts } from "@/lib/recipe-drafts";
import { type RecipeSelection, useFavourite, useRecipes } from "@/lib/recipes";
import { Button } from "../ui/button";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { FieldError } from "../ui/field";
import { FavouriteButton } from "../ui/favourite-button";
import { RECIPE_GRID, RecipeCard, RecipeCardSkeleton } from "../ui/recipe-card";

type RecipeListProps = {
  /** Small cards in at least two columns, also on a phone. */
  layout?: "adaptive" | "compact";
  headingLevel?: 2 | 3;
  selection: RecipeSelection;
  /** Shown when nothing matches. */
  empty: ReactNode;
  /** After a favourite was saved. */
  onFavouriteSaved?: (recipe: RecipeSummary) => void;
};

/** Recipes as cards, with everything that can happen while they load. */
export function RecipeList({
  layout = "adaptive",
  headingLevel = 2,
  selection,
  empty,
  onFavouriteSaved,
}: RecipeListProps) {
  const query = useRecipes(selection);
  const { recipes, total, error, fetchNextPage } = query;
  const favourite = useFavourite(onFavouriteSaved);
  const kept = useDrafts(readKeptRecipes);
  const list = useRef<HTMLUListElement>(null);
  const continueAt = useRef<number>(null);

  // The keyboard and screen readers continue with the first of the new recipes.
  const count = recipes?.length ?? 0;
  useEffect(() => {
    if (continueAt.current === null || count <= continueAt.current) return;
    list.current?.children[continueAt.current]
      ?.querySelector("a")
      ?.focus({ preventScroll: true });
    continueAt.current = null;
  }, [count]);

  if (!recipes) {
    if (error) {
      return (
        <ErrorMessage
          title="Nie udało się wczytać przepisów."
          action={
            <Button
              icon="retry"
              pending={query.isFetching}
              onClick={() => void query.refetch()}
            >
              Spróbuj ponownie
            </Button>
          }
        >
          {errorMessage(error)}
        </ErrorMessage>
      );
    }
    return (
      <div className="flex flex-col gap-6">
        <LoadingIndicator>Wczytuję przepisy…</LoadingIndicator>
        <div className={RECIPE_GRID[layout]}>
          {Array.from({ length: 4 }, (_, index) => (
            <RecipeCardSkeleton key={index} layout={layout} />
          ))}
        </div>
      </div>
    );
  }

  if (recipes.length === 0) return empty;

  const waitingIds = new Set(
    kept.flatMap(({ draft }) => (draft.waiting ? draft.recipeId : [])),
  );

  return (
    <>
      <ul ref={list} aria-label="Przepisy" className={RECIPE_GRID[layout]}>
        {recipes.map((recipe) => {
          const photo = recipe.dishPhoto && photoSources(recipe.dishPhoto);
          return (
            <li key={recipe.id}>
              <RecipeCard
                layout={layout}
                headingLevel={headingLevel}
                title={recipe.name}
                href={`/przepisy/${recipe.id}`}
                categories={recipe.categories}
                imageSrc={photo?.src}
                imageSrcSet={photo?.srcSet}
                action={
                  <FavouriteButton
                    onPhoto
                    title={recipe.name}
                    isFavourite={recipe.isFavourite}
                    onToggle={() => favourite.toggle(recipe)}
                  />
                }
                note={
                  waitingIds.has(recipe.id) ? "Zapisano na tym urządzeniu" : undefined
                }
                error={
                  favourite.failedId === recipe.id && (
                    <div role="alert" className="mt-1">
                      <FieldError>{errorMessage(favourite.error)}</FieldError>
                    </div>
                  )
                }
              />
            </li>
          );
        })}
      </ul>
      {query.hasNextPage && (
        <div className="mt-10 flex flex-col items-center gap-4 text-center">
          <p>
            Widzisz {recipes.length} z {total}.
          </p>
          {query.isFetchNextPageError && (
            <ErrorMessage title="Nie udało się wczytać kolejnych przepisów.">
              {errorMessage(error)}
            </ErrorMessage>
          )}
          <Button
            variant="secondary"
            icon="expand"
            pending={query.isFetchingNextPage}
            onClick={() => {
              continueAt.current = recipes.length;
              void fetchNextPage();
            }}
          >
            {query.isFetchingNextPage ? "Wczytuję…" : "Pokaż więcej"}
          </Button>
        </div>
      )}
    </>
  );
}
