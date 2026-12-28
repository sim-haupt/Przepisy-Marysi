"use client";

import { useCategories } from "@/lib/labels";
import { putSelectionIntoAddress, useSelectionFromAddress } from "@/lib/recipe-address";
import { ALL_RECIPES, type RecipeSelection, useRecipes } from "@/lib/recipes";
import { Button, ButtonLink } from "../ui/button";
import { EmptyState } from "../ui/feedback";
import { RecipeChoices } from "./recipe-choices";
import { RecipeList } from "./recipe-list";
import { RecipeSearch } from "./recipe-search";

/** The first page: the whole collection, with a way to find something in it. */
export function RecipeCollection() {
  const address = useSelectionFromAddress();
  const { data: categories } = useCategories({ enabled: address.categoryIds.length > 0 });
  const chosen = categories?.filter(({ id }) => address.categoryIds.includes(id));
  // An address from before can name a category that has been deleted since.
  const categoryIds = chosen?.map(({ id }) => id) ?? address.categoryIds;
  const selection = { ...address, categoryIds };
  const { total, isPlaceholderData } = useRecipes(selection);
  const isNarrowed = selection.search !== "" || selection.categoryIds.length > 0;

  function change(next: Partial<RecipeSelection>) {
    putSelectionIntoAddress({ ...selection, ...next });
  }

  const showAll = (variant: "secondary" | "text") => (
    <Button
      variant={variant}
      onClick={() => change({ ...ALL_RECIPES, order: selection.order })}
    >
      Pokaż wszystkie przepisy
    </Button>
  );

  return (
    <div className="@container">
      <div className="mb-6 flex flex-col gap-4 @min-[44rem]:flex-row @min-[44rem]:items-center">
        <div className="min-w-0 grow">
          <RecipeSearch
            search={selection.search}
            onSearch={(search) => change({ search })}
          />
        </div>
        <RecipeChoices selection={selection} onChange={change} />
      </div>

      <div className="flex flex-wrap items-center gap-x-6">
        {/* Always on the page, because screen readers miss a region that has just appeared. */}
        <p role="status">
          {isNarrowed && !isPlaceholderData && Boolean(total) && (
            <>
              {chosen && chosen.length > 0 && (
                <>
                  {chosen.length === 1 ? "Kategoria" : "Kategorie"}:{" "}
                  <strong>{chosen.map(({ name }) => name).join(", ")}</strong>.{" "}
                </>
              )}
              Znaleziono: {total}
            </>
          )}
        </p>
        {isNarrowed && Boolean(total) && (
          <div className="mb-4 -ml-3">{showAll("text")}</div>
        )}
      </div>

      <RecipeList
        selection={selection}
        empty={
          isNarrowed ? (
            <EmptyState title="Nie ma takiego przepisu" action={showAll("secondary")}>
              Sprawdź pisownię albo poszukaj innego słowa lub kategorii.
            </EmptyState>
          ) : (
            <EmptyState
              title="Tu będą Twoje przepisy"
              action={
                <ButtonLink icon="add" href="/dodaj">
                  Dodaj pierwszy przepis
                </ButtonLink>
              }
            >
              Dodaj pierwszy przepis ręcznie lub zrób zdjęcie przepisu z zeszytu.
            </EmptyState>
          )
        }
      />
    </div>
  );
}
