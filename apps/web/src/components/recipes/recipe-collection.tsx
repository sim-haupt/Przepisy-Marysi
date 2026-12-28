"use client";

import type { Label } from "@przepisy/shared";
import { useCategories, useTags } from "@/lib/labels";
import { putSelectionIntoAddress, useCollectionSelection } from "@/lib/recipe-address";
import { setRecipeOrder } from "@/lib/recipe-order";
import { type RecipeSelection, useRecipes } from "@/lib/recipes";
import { recipeCountText } from "../labels/label-texts";
import { Button, ButtonLink } from "../ui/button";
import { EmptyState } from "../ui/feedback";
import { SectionHeading } from "../ui/headings";
import { CategoryChips } from "./category-chips";
import { ChosenFilters } from "./chosen-filters";
import { countFilters, NO_FILTERS, RecipeChoices } from "./recipe-choices";
import { RecipeList } from "./recipe-list";
import { RecipeSearch } from "./recipe-search";
import { RecipeSorting } from "./recipe-sorting";

/** An address from before can name a category or a tag that has been deleted since. */
const existing = (ids: string[], labels: Label[] | undefined) =>
  labels ? ids.filter((id) => labels.some((label) => label.id === id)) : ids;

const chosenLabels = (ids: string[], labels: Label[] = []) =>
  labels.filter(({ id }) => ids.includes(id));

/** The first page: the whole collection, with a way to find something in it. */
export function RecipeCollection() {
  const address = useCollectionSelection();
  const { data: categories } = useCategories({ enabled: address.categoryIds.length > 0 });
  const { data: tags } = useTags({ enabled: address.tagIds.length > 0 });
  const selection = {
    ...address,
    categoryIds: existing(address.categoryIds, categories),
    tagIds: existing(address.tagIds, tags),
  };
  const { total, isPlaceholderData } = useRecipes(selection);
  const isFiltered = countFilters(selection) > 0;
  const isNarrowed = selection.search !== "" || isFiltered;

  function change({ order, ...next }: Partial<RecipeSelection>) {
    if (order) setRecipeOrder(order);
    putSelectionIntoAddress({ ...selection, ...next });
  }

  return (
    <div className="@container flex flex-col">
      <RecipeSearch
        search={selection.search}
        onSearch={(search) => change({ search })}
        onChooseTag={(id) =>
          change({ search: "", tagIds: [...new Set([...selection.tagIds, id])] })
        }
        filters={
          <RecipeChoices
            selection={selection}
            onChange={change}
            total={isPlaceholderData ? undefined : total}
          />
        }
      />
      <div className="mt-4 mb-5">
        <CategoryChips
          selected={selection.categoryIds}
          onChange={(categoryIds) => change({ categoryIds })}
        />
      </div>
      <ChosenFilters
        selection={selection}
        tags={chosenLabels(selection.tagIds, tags)}
        onChange={change}
      />
      <div className="mb-3">
        <SectionHeading
          count={
            total ? { value: total, label: `Liczba przepisów: ${total}` } : undefined
          }
          action={
            total !== 0 && (
              <RecipeSorting
                selection={selection}
                onChange={(order) => change({ order })}
              />
            )
          }
        >
          Moje przepisy
        </SectionHeading>
      </div>
      {/* Always on the page, because screen readers miss a region that has just appeared. */}
      <p role="status" className="mb-3 text-small text-ink-secondary empty:mb-0">
        {isNarrowed &&
          !isPlaceholderData &&
          Boolean(total) &&
          `Znaleziono: ${recipeCountText(total!)}`}
      </p>

      <RecipeList
        headingLevel={3}
        selection={selection}
        empty={
          isNarrowed ? (
            <EmptyState
              headingLevel={3}
              title="Nie znaleziono przepisów."
              action={
                <div className="flex flex-wrap justify-center gap-3">
                  {selection.search !== "" && (
                    <Button variant="secondary" onClick={() => change({ search: "" })}>
                      Wyczyść wyszukiwanie
                    </Button>
                  )}
                  {isFiltered && (
                    <Button variant="secondary" onClick={() => change(NO_FILTERS)}>
                      Wyczyść filtry
                    </Button>
                  )}
                </div>
              }
            >
              {selection.search !== ""
                ? "Spróbuj wpisać inną nazwę lub składnik."
                : "Żaden przepis nie pasuje do wszystkich wybranych filtrów."}
            </EmptyState>
          ) : (
            <EmptyState
              headingLevel={3}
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
