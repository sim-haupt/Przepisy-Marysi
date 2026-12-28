"use client";

import type { RecipeDetails } from "@przepisy/shared";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { photoSources } from "@/lib/photos";
import { useFavourite, useRecipe } from "@/lib/recipes";
import { RecipeOriginals } from "../photos/recipe-originals";
import { AppearanceButton } from "../shell/appearance-button";
import { TopBar } from "../shell/top-bar";
import { Button, ButtonLink } from "../ui/button";
import { ChipList, TagChip } from "../ui/chips";
import { FavouriteButton } from "../ui/favourite-button";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { FieldError } from "../ui/field";
import { RecipeTitle, SectionHeading } from "../ui/headings";
import { RecipeImage } from "../ui/recipe-image";
import { UnfinishedEdit } from "./form/edit-recipe";

/** One recipe, to read while cooking. Nothing is folded away. */
export function RecipePage() {
  const { id } = useParams<{ id: string }>();
  // What the list knew is on the screen at once, while the rest is still loading.
  const { data: recipe, summary, error, isFetching, refetch } = useRecipe(id);
  const favourite = useFavourite();

  return (
    <div className="@container mx-auto max-w-[64rem]">
      <TopBar back="/" title="Przepis">
        {summary && (
          <FavouriteButton
            title={summary.name}
            isFavourite={summary.isFavourite}
            onToggle={() => favourite.toggle(summary)}
          />
        )}
        <AppearanceButton />
      </TopBar>
      <article className="flex flex-col gap-7">
        {summary && (
          <header className="flex flex-col gap-4">
            <div className="aspect-4/3 overflow-hidden rounded-photo @min-[44rem]:aspect-[2.2]">
              <RecipeImage
                title={summary.name}
                sizes="(min-width: 68rem) 64rem, 100vw"
                {...(summary.dishPhoto && photoSources(summary.dishPhoto))}
              />
            </div>
            {favourite.failedId && (
              <div role="alert">
                <FieldError>{errorMessage(favourite.error)}</FieldError>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <RecipeTitle>{summary.name}</RecipeTitle>
              <Labels categories={summary.categories} tags={recipe?.tags ?? []} />
            </div>
            <UnfinishedEdit key={id} id={id} />
          </header>
        )}
        {!summary && <h1 className="sr-only">Przepis</h1>}
        {recipe ? (
          <RecipeText recipe={recipe} />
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
      </article>
    </div>
  );
}

function Labels({ categories, tags }: { categories: string[]; tags: string[] }) {
  return (
    <>
      {categories.length > 0 && (
        <p className="text-small text-ink-secondary">{categories.join(", ")}</p>
      )}
      {tags.length > 0 && (
        <ChipList label="Tagi">
          {tags.map((tag) => (
            <TagChip key={tag}>{tag}</TagChip>
          ))}
        </ChipList>
      )}
    </>
  );
}

/** The ids of ingredients and steps survive edits, so cooking tools can remember them. */
function RecipeText({ recipe }: { recipe: RecipeDetails }) {
  return (
    <>
      <div className="grid items-start gap-7 @min-[44rem]:grid-cols-[minmax(0,42fr)_minmax(0,58fr)] @min-[44rem]:gap-6">
        <Section id="ingredients" title="Składniki">
          <div className="flex flex-col gap-5 @min-[44rem]:rounded-card @min-[44rem]:surface-default @min-[44rem]:p-6">
            {recipe.ingredientGroups.map(({ id, name, ingredients }) => (
              <div key={id} className="flex flex-col gap-2 @min-[44rem]:gap-3">
                {name && <h3 className="text-body font-medium">{name}</h3>}
                <ul className="flex flex-col gap-1.5 @min-[44rem]:gap-3">
                  {ingredients.map((ingredient) => (
                    <li key={ingredient.id} className="whitespace-pre-line">
                      {ingredient.text}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>

        <Section id="steps" title="Sposób przygotowania">
          <ol className="flex flex-col gap-2.5">
            {recipe.steps.map((step, index) => (
              <li
                key={step.id}
                className="flex items-start gap-3.5 rounded-tile surface-default p-3 pr-4"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-small tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <p className="min-w-0 self-center py-1 text-instruction whitespace-pre-line">
                  {step.text}
                </p>
              </li>
            ))}
          </ol>
        </Section>
      </div>

      {(recipe.tips.length > 0 || recipe.personalNotes) && (
        <div className="grid items-start gap-7 @min-[44rem]:auto-cols-fr @min-[44rem]:grid-flow-col @min-[44rem]:gap-6">
          {recipe.tips.length > 0 && (
            <Section id="tips" title="Wskazówki">
              <div className="flex flex-col gap-3 rounded-card surface-default p-5">
                {recipe.tips.map((tip, index) => (
                  <p key={index} className="whitespace-pre-line">
                    {tip}
                  </p>
                ))}
              </div>
            </Section>
          )}
          {recipe.personalNotes && (
            <Section id="notes" title="Moje notatki">
              <p className="rounded-card surface-default p-5 whitespace-pre-line">
                {recipe.personalNotes}
              </p>
            </Section>
          )}
        </div>
      )}

      {recipe.originalPhotos.length > 0 && (
        <Section id="originals" title="Oryginalny przepis">
          <RecipeOriginals photos={recipe.originalPhotos} />
        </Section>
      )}

      {/* What can be done with the whole recipe. Later actions, such as printing, belong here. */}
      <div className="flex flex-wrap gap-3 border-t border-divider pt-5">
        <ButtonLink
          variant="secondary"
          icon="edit"
          href={`/przepisy/${recipe.id}/popraw`}
        >
          Popraw przepis
        </ButtonLink>
      </div>
    </>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <SectionHeading id={id}>{title}</SectionHeading>
      {children}
    </section>
  );
}
