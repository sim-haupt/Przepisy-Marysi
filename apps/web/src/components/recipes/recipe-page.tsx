"use client";

import { useParams } from "next/navigation";
import { errorMessage } from "@/lib/api/error-messages";
import { useFavourite, useRecipe } from "@/lib/recipes";
import { BackButton } from "../shell/back-button";
import { Button } from "../ui/button";
import { FavouriteButton } from "../ui/favourite-button";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { FieldError } from "../ui/field";
import { PageHeading } from "../ui/headings";
import { ReadingColumn } from "../ui/page";
import { RecipeImage } from "../ui/recipe-image";

/** So far only what the card shows. A later phase adds the text of the recipe. */
export function RecipePage() {
  const { id } = useParams<{ id: string }>();
  const { data: recipe, error, isFetching, refetch } = useRecipe(id);
  const favourite = useFavourite();

  return (
    <ReadingColumn>
      <BackButton fallback="/" />
      {recipe ? (
        <article className="mt-2 flex flex-col gap-4">
          <div className="aspect-4/3 overflow-hidden rounded-image">
            <RecipeImage title={recipe.name} src={recipe.photoUrl} />
          </div>
          <PageHeading>{recipe.name}</PageHeading>
          {recipe.categories.length > 0 && (
            <p className="text-text-secondary">{recipe.categories.join(", ")}</p>
          )}
          <div className="-ml-3">
            <FavouriteButton
              title={recipe.name}
              isFavourite={recipe.isFavourite}
              onToggle={() => favourite.toggle(recipe)}
            />
            {favourite.failedId && (
              <div role="alert" className="px-3">
                <FieldError>{errorMessage(favourite.error)}</FieldError>
              </div>
            )}
          </div>
          <p>
            Składników i sposobu przygotowania nie można tu jeszcze przeczytać. Ta część
            książki nie jest jeszcze gotowa.
          </p>
        </article>
      ) : error ? (
        <ErrorMessage
          action={
            <Button icon="retry" pending={isFetching} onClick={() => void refetch()}>
              Spróbuj ponownie
            </Button>
          }
        >
          {errorMessage(error)}
        </ErrorMessage>
      ) : (
        <LoadingIndicator>Otwieram przepis…</LoadingIndicator>
      )}
    </ReadingColumn>
  );
}
