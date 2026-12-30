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
import { Button, ButtonLink, ButtonRow, RoundButton } from "../ui/button";
import { CategoryPill, ChipList, TagChip } from "../ui/chips";
import { FavouriteButton } from "../ui/favourite-button";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { FieldError } from "../ui/field";
import { RecipeTitle, SectionHeading } from "../ui/headings";
import { Icon } from "../ui/icon";
import { RecipeImage } from "../ui/recipe-image";
import { CustomTimerButton } from "./cooking/custom-timer";
import {
  KeepScreenOnButton,
  KeepScreenOnProblem,
  useKeepScreenOn,
} from "./cooking/keep-screen-on";
import { PrintRecipe } from "./cooking/print-recipe";
import { ReadAloudSheet } from "./cooking/read-aloud";
import { StepTimers } from "./cooking/step-timers";
import { UnfinishedEdit } from "./form/edit-recipe";
import { MoveToTrash } from "./move-to-trash";

/** One recipe, to read while cooking. Nothing is folded away. */
export function RecipePage() {
  const { id } = useParams<{ id: string }>();
  // Another recipe starts anew: the screen may go dark again, and nothing is being chosen.
  return <OneRecipe key={id} id={id} />;
}

function OneRecipe({ id }: { id: string }) {
  // What the list knew is on the screen at once, while the rest is still loading.
  const { data: recipe, summary, error, isFetching, refetch, isOnlyHere } = useRecipe(id);
  const favourite = useFavourite();
  const [isChoosingReading, setIsChoosingReading] = useState(false);
  const screen = useKeepScreenOn();

  return (
    <div className="@container mx-auto max-w-[64rem]">
      <TopBar back="/">
        {/* First, so that the others stay in place when it appears. */}
        {recipe && (
          <div data-read-aloud>
            <RoundButton
              label="Czytaj na głos"
              aria-haspopup="dialog"
              onClick={() => setIsChoosingReading(true)}
            >
              <Icon name="read" />
            </RoundButton>
          </div>
        )}
        {summary && <CustomTimerButton recipe={summary} />}
        {summary && <KeepScreenOnButton {...screen} />}
        <AppearanceButton />
      </TopBar>
      <article className="flex flex-col gap-7">
        {summary && (
          <header className="flex flex-col gap-4">
            {/* Many categories in large text make the photograph higher, and never cover the heart. */}
            <div className="relative flex aspect-4/3 flex-col items-start justify-between gap-3 p-3 @min-[44rem]:aspect-[2.2]">
              <div className="absolute inset-0 overflow-hidden rounded-card">
                <RecipeImage
                  title={summary.name}
                  sizes="(min-width: 68rem) 64rem, 100vw"
                  {...(summary.dishPhoto && photoSources(summary.dishPhoto))}
                />
              </div>
              <div className="relative self-end">
                <FavouriteButton
                  onPhoto
                  title={summary.name}
                  isFavourite={summary.isFavourite}
                  onToggle={() => favourite.toggle(summary)}
                />
              </div>
              {summary.categories.length > 0 && (
                <div className="relative max-w-full">
                  <ChipList label="Kategorie">
                    {summary.categories.map((category) => (
                      <CategoryPill key={category}>{category}</CategoryPill>
                    ))}
                  </ChipList>
                </div>
              )}
            </div>
            {favourite.failedId && (
              <div role="alert">
                <FieldError>{errorMessage(favourite.error)}</FieldError>
              </div>
            )}
            <KeepScreenOnProblem {...screen} />
            <div className="flex min-w-0 flex-col gap-2">
              <RecipeTitle>{summary.name}</RecipeTitle>
              {recipe && recipe.tags.length > 0 && (
                <ChipList label="Tagi">
                  {recipe.tags.map((tag) => (
                    <TagChip key={tag}>{tag}</TagChip>
                  ))}
                </ChipList>
              )}
            </div>
            <UnfinishedEdit id={id} />
          </header>
        )}
        {!summary && (
          <>
            <h1 className="sr-only">Przepis</h1>
            {/* The cookbook may have lost a recipe that this device still has. */}
            <UnfinishedEdit id={id} />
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
  const hasSteps = recipe.steps.length > 0;
  return (
    <>
      <div
        className={`grid items-start gap-7 ${hasSteps ? "@min-[44rem]:grid-cols-[minmax(0,42fr)_minmax(0,58fr)] @min-[44rem]:gap-6" : ""}`}
      >
        <Section
          id="ingredients"
          title="Składniki"
          count={{
            value: ingredientCount,
            label: `Liczba składników: ${ingredientCount}`,
          }}
        >
          <div className="flex flex-col gap-4 rounded-card surface-card px-5 py-2.5">
            {recipe.ingredientGroups.map(({ id, name, ingredients }) => (
              <div key={id}>
                {name && (
                  <h3 className="mt-2 mb-1 w-fit max-w-full rounded-card bg-accent-soft px-4 py-1 text-body font-medium">
                    {name}
                  </h3>
                )}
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

        {hasSteps && (
          <Section id="steps" title="Sposób przygotowania">
            <ol className="flex flex-col gap-2.5">
              {recipe.steps.map((step, index) => (
                <Step key={step.id} recipe={recipe} step={step} number={index + 1} />
              ))}
            </ol>
          </Section>
        )}
      </div>

      {(recipe.tips.length > 0 || recipe.personalNotes) && (
        <div className="grid items-start gap-7 @min-[44rem]:auto-cols-fr @min-[44rem]:grid-flow-col @min-[44rem]:gap-6">
          {recipe.tips.length > 0 && (
            <Section id="tips" title="Wskazówki">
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
            <Section id="notes" title="Moje notatki">
              <p className="rounded-card surface-card p-5 whitespace-pre-line">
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

      {/* What can be done with the whole recipe. */}
      <div className="border-t border-divider pt-5">
        <ButtonRow>
          <ButtonLink
            variant="secondary"
            icon="edit"
            href={`/przepisy/${recipe.id}/popraw`}
          >
            Edytuj
          </ButtonLink>
          <PrintRecipe recipe={recipe} />
          {canBeTrashed && <MoveToTrash recipe={recipe} />}
        </ButtonRow>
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
  count,
  children,
}: {
  id: string;
  title: string;
  count?: { value: number; label: string };
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <SectionHeading id={id} count={count}>
        {title}
      </SectionHeading>
      {children}
    </section>
  );
}
