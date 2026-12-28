"use client";

import type { RecipeDetails } from "@przepisy/shared";
import { useParams } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { spokenStepId, useReading } from "@/lib/cooking/reader";
import { photoSources } from "@/lib/photos";
import { splitIngredient } from "@/lib/ingredient-amount";
import { useFavourite, useRecipe } from "@/lib/recipes";
import { RecipeOriginals } from "../photos/recipe-originals";
import { AppearanceButton } from "../shell/appearance-button";
import { TopBar } from "../shell/top-bar";
import { Button, ButtonLink, PhotoButton } from "../ui/button";
import { CategoryPill, ChipList, TagChip } from "../ui/chips";
import { FavouriteButton } from "../ui/favourite-button";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { FieldError } from "../ui/field";
import { RecipeTitle, SectionHeading } from "../ui/headings";
import { Icon, type IconName } from "../ui/icon";
import { RecipeImage } from "../ui/recipe-image";
import { KeepScreenOn } from "./cooking/keep-screen-on";
import { PrintRecipe } from "./cooking/print-recipe";
import { ReadAloudSheet } from "./cooking/read-aloud";
import { StepTimers } from "./cooking/step-timers";
import { UnfinishedEdit } from "./form/edit-recipe";
import { MoveToTrash } from "./move-to-trash";

/** One recipe, to read while cooking. Nothing is folded away. */
export function RecipePage() {
  const { id } = useParams<{ id: string }>();
  // What the list knew is on the screen at once, while the rest is still loading.
  const { data: recipe, summary, error, isFetching, refetch, isOnlyHere } = useRecipe(id);
  const favourite = useFavourite();
  const [isChoosingReading, setIsChoosingReading] = useState(false);
  const readAloud = {
    icon: "read",
    "aria-haspopup": "dialog",
    onClick: () => setIsChoosingReading(true),
    children: "Czytaj na głos",
  } as const;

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
            <div className="relative aspect-4/3 overflow-hidden rounded-card @min-[44rem]:aspect-[2.2]">
              <RecipeImage
                title={summary.name}
                sizes="(min-width: 68rem) 64rem, 100vw"
                {...(summary.dishPhoto && photoSources(summary.dishPhoto))}
              />
              {recipe && summary.dishPhoto && (
                <div
                  data-read-aloud
                  className="absolute bottom-3 left-3 @min-[44rem]:hidden"
                >
                  <PhotoButton {...readAloud} />
                </div>
              )}
            </div>
            {favourite.failedId && (
              <div role="alert">
                <FieldError>{errorMessage(favourite.error)}</FieldError>
              </div>
            )}
            <div className="flex flex-col items-start gap-4 @min-[44rem]:flex-row @min-[44rem]:justify-between">
              <div className="flex max-w-full min-w-0 flex-col gap-2">
                <RecipeTitle>{summary.name}</RecipeTitle>
                <Labels categories={summary.categories} tags={recipe?.tags ?? []} />
              </div>
              {recipe && (
                <>
                  <div data-read-aloud className="hidden shrink-0 @min-[44rem]:block">
                    <Button {...readAloud} />
                  </div>
                  {!summary.dishPhoto && (
                    <div data-read-aloud className="@min-[44rem]:hidden">
                      <Button variant="secondary" {...readAloud} />
                    </div>
                  )}
                </>
              )}
            </div>
            {recipe && <KeepScreenOn key={`screen-${id}`} />}
            <UnfinishedEdit key={id} id={id} />
          </header>
        )}
        {!summary && (
          <>
            <h1 className="sr-only">Przepis</h1>
            {/* The cookbook may have lost a recipe that this device still has. */}
            <UnfinishedEdit key={id} id={id} />
          </>
        )}
        {recipe ? (
          <>
            <RecipeText recipe={recipe} canBeTrashed={!isOnlyHere} />
            <ReadAloudSheet
              recipe={recipe}
              open={isChoosingReading}
              onClose={() => setIsChoosingReading(false)}
            />
          </>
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
        <ChipList label="Kategorie">
          {categories.map((category) => (
            <CategoryPill key={category}>{category}</CategoryPill>
          ))}
        </ChipList>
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
function RecipeText({
  recipe,
  canBeTrashed,
}: {
  recipe: RecipeDetails;
  canBeTrashed: boolean;
}) {
  const ingredientCount = recipe.ingredientGroups.reduce(
    (sum, { ingredients }) => sum + ingredients.length,
    0,
  );
  return (
    <>
      <div className="grid items-start gap-7 @min-[44rem]:grid-cols-[minmax(0,42fr)_minmax(0,58fr)] @min-[44rem]:gap-6">
        <Section
          id="ingredients"
          title="Składniki"
          icon="ingredients"
          count={{
            value: ingredientCount,
            label: `Liczba składników: ${ingredientCount}`,
          }}
        >
          <div className="flex flex-col gap-4 rounded-card surface-card px-5 py-2.5">
            {recipe.ingredientGroups.map(({ id, name, ingredients }) => (
              <div key={id}>
                {name && <h3 className="pt-2 pb-1 text-body font-semibold">{name}</h3>}
                <ul className="divide-y divide-divider">
                  {ingredients.map((ingredient) => (
                    <li key={ingredient.id} className="py-2.5 whitespace-pre-line">
                      <IngredientText>{ingredient.text}</IngredientText>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>

        <Section id="steps" title="Sposób przygotowania" icon="steps">
          <ol className="flex flex-col gap-2.5">
            {recipe.steps.map((step, index) => (
              <Step key={step.id} recipe={recipe} step={step} number={index + 1} />
            ))}
          </ol>
        </Section>
      </div>

      {(recipe.tips.length > 0 || recipe.personalNotes) && (
        <div className="grid items-start gap-7 @min-[44rem]:auto-cols-fr @min-[44rem]:grid-flow-col @min-[44rem]:gap-6">
          {recipe.tips.length > 0 && (
            <Section id="tips" title="Wskazówki" icon="tip">
              <div className="flex flex-col gap-3 rounded-card surface-card p-5">
                {recipe.tips.map((tip, index) => (
                  <p key={index} className="whitespace-pre-line">
                    {tip}
                  </p>
                ))}
              </div>
            </Section>
          )}
          {recipe.personalNotes && (
            <Section id="notes" title="Moje notatki" icon="notes">
              <p className="rounded-card surface-card p-5 whitespace-pre-line">
                {recipe.personalNotes}
              </p>
            </Section>
          )}
        </div>
      )}

      {recipe.originalPhotos.length > 0 && (
        <Section id="originals" title="Oryginalny przepis" icon="photos">
          <RecipeOriginals photos={recipe.originalPhotos} />
        </Section>
      )}

      {/* What can be done with the whole recipe. */}
      <div className="flex flex-wrap gap-3 border-t border-divider pt-5">
        <ButtonLink
          variant="secondary"
          icon="edit"
          href={`/przepisy/${recipe.id}/popraw`}
        >
          Popraw przepis
        </ButtonLink>
        <PrintRecipe recipe={recipe} />
        {canBeTrashed && <MoveToTrash recipe={recipe} />}
      </div>
    </>
  );
}

/** Exactly what was written. Only the amount is bolder, where it is certain. */
function IngredientText({ children }: { children: string }) {
  const { before, amount, after } = splitIngredient(children);
  return (
    <>
      {before}
      {amount && <span className="font-semibold">{amount}</span>}
      {after}
    </>
  );
}

/** The step that is being read has an edge and a loudspeaker, and comes into view. */
function Step({
  recipe,
  step,
  number,
}: {
  recipe: RecipeDetails;
  step: { id: string; text: string };
  number: number;
}) {
  const isSpoken = spokenStepId(useReading()) === step.id;
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!isSpoken) return;
    // The controls above the navigation have to be there first, because they cover a part.
    const timeout = setTimeout(() => {
      const element = row.current;
      if (!element) return;
      const isTall = element.offsetHeight > window.innerHeight * 0.4;
      element.scrollIntoView({ block: isTall ? "start" : "center", behavior: "smooth" });
    }, 100);
    return () => clearTimeout(timeout);
  }, [isSpoken]);

  return (
    <li
      ref={row}
      aria-current={isSpoken ? "step" : undefined}
      className={`flex scroll-mt-4 flex-col gap-3 rounded-card surface-card p-3.5 ${isSpoken ? "outline-3 outline-accent" : ""}`}
    >
      <div className="flex items-start gap-3.5 pr-1">
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-full text-small font-medium tabular-nums ${isSpoken ? "bg-accent text-on-accent" : "bg-secondary text-on-secondary"}`}
        >
          {isSpoken ? (
            <>
              <Icon name="read" />
              <span className="sr-only">{number}</span>
            </>
          ) : (
            String(number).padStart(2, "0")
          )}
        </span>
        <p className="min-w-0 self-center py-1 text-instruction whitespace-pre-line">
          {step.text}
        </p>
      </div>
      <StepTimers recipe={recipe} step={step} stepNumber={number} />
    </li>
  );
}

function Section({
  id,
  title,
  icon,
  count,
  children,
}: {
  id: string;
  title: string;
  icon: IconName;
  count?: { value: number; label: string };
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <SectionHeading id={id} icon={icon} count={count}>
        {title}
      </SectionHeading>
      {children}
    </section>
  );
}
