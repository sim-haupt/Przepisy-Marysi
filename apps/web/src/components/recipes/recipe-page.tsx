"use client";

import type { RecipeDetails, RecipeSummary } from "@przepisy/shared";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { useFavourite, useRecipe } from "@/lib/recipes";
import { BackButton } from "../shell/back-button";
import { Button, ButtonLink } from "../ui/button";
import { ChipList, TagChip } from "../ui/chips";
import { FavouriteButton } from "../ui/favourite-button";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { FieldError } from "../ui/field";
import { PageHeading, SectionHeading } from "../ui/headings";
import { ReadingColumn } from "../ui/page";
import { RecipeImage } from "../ui/recipe-image";
import { UnfinishedEdit } from "./form/edit-recipe";

/** One recipe, to read while cooking. Nothing is folded away. */
export function RecipePage() {
  const { id } = useParams<{ id: string }>();
  // What the list knew is on the screen at once, while the rest is still loading.
  const { data: recipe, summary, error, isFetching, refetch } = useRecipe(id);

  return (
    <ReadingColumn>
      <BackButton fallback="/" />
      <article className="mt-2 flex flex-col gap-10">
        {summary && (
          <header className="flex flex-col gap-4">
            <div className="aspect-4/3 overflow-hidden rounded-image">
              <RecipeImage title={summary.name} src={summary.photoUrl} />
            </div>
            <PageHeading>{summary.name}</PageHeading>
            <Labels categories={summary.categories} tags={recipe?.tags ?? []} />
            <Actions recipe={summary} />
            <UnfinishedEdit key={id} id={id} />
          </header>
        )}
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
    </ReadingColumn>
  );
}

function Labels({ categories, tags }: { categories: string[]; tags: string[] }) {
  return (
    <>
      {categories.length > 0 && (
        <p className="text-text-secondary">{categories.join(", ")}</p>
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

/** What can be done with the whole recipe. Later actions, such as printing, belong here. */
function Actions({ recipe }: { recipe: RecipeSummary }) {
  const favourite = useFavourite();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <ButtonLink
          variant="secondary"
          icon="edit"
          href={`/przepisy/${recipe.id}/popraw`}
        >
          Popraw przepis
        </ButtonLink>
        <div className="-mx-3">
          <FavouriteButton
            title={recipe.name}
            isFavourite={recipe.isFavourite}
            onToggle={() => favourite.toggle(recipe)}
          />
        </div>
      </div>
      {favourite.failedId && (
        <div role="alert" className="mt-2">
          <FieldError>{errorMessage(favourite.error)}</FieldError>
        </div>
      )}
    </div>
  );
}

/** The ids of ingredients and steps survive edits, so cooking tools can remember them. */
function RecipeText({ recipe }: { recipe: RecipeDetails }) {
  return (
    <>
      <Section id="ingredients" title="Składniki">
        {recipe.ingredientGroups.map(({ id, name, ingredients }) => (
          <div key={id} className="flex flex-col gap-2">
            {name && <h3 className="text-body font-bold">{name}</h3>}
            <ul className="flex list-disc flex-col gap-2 pl-6 marker:text-accent">
              {ingredients.map((ingredient) => (
                <li key={ingredient.id} className="whitespace-pre-line">
                  {ingredient.text}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Section>

      <Section id="steps" title="Sposób przygotowania">
        <ol className="flex flex-col gap-6">
          {recipe.steps.map((step, index) => (
            <li key={step.id} className="flex items-start gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-soft font-bold text-primary">
                {index + 1}
              </span>
              <p className="min-w-0 pt-0.5 text-instruction whitespace-pre-line">
                {step.text}
              </p>
            </li>
          ))}
        </ol>
      </Section>

      {recipe.tips.length > 0 && (
        <Section id="tips" title="Wskazówki">
          {recipe.tips.map((tip, index) => (
            <p key={index} className="whitespace-pre-line">
              {tip}
            </p>
          ))}
        </Section>
      )}

      {recipe.personalNotes && (
        <Section id="notes" title="Moje notatki">
          <p className="whitespace-pre-line">{recipe.personalNotes}</p>
        </Section>
      )}

      {recipe.originalPhotoUrls.length > 0 && (
        <Section id="originals" title="Oryginalne zdjęcia">
          {recipe.originalPhotoUrls.map((url, index) => (
            // Private photographs come from the API with a cookie, as in RecipeImage.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={url}
              src={url}
              alt={`Oryginał przepisu, zdjęcie ${index + 1}`}
              loading="lazy"
              className="w-full rounded-image"
            />
          ))}
        </Section>
      )}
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
    <section aria-labelledby={id} className="flex flex-col gap-5">
      <SectionHeading id={id}>{title}</SectionHeading>
      {children}
    </section>
  );
}
