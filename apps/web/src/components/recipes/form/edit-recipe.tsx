"use client";

import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { readDraft, removeDraft } from "@/lib/recipe-drafts";
import { fingerprint, formFromRecipe } from "@/lib/recipe-form";
import { useRecipeToEdit } from "@/lib/recipes";
import { TopBar } from "../../shell/top-bar";
import { Button, ButtonLink } from "../../ui/button";
import { ErrorMessage, LoadingIndicator } from "../../ui/feedback";
import { PageHeading } from "../../ui/headings";
import { ReadingColumn } from "../../ui/page";
import { RecipeForm } from "./recipe-form";
import { UnfinishedRecipe } from "./unfinished-recipe";

const formPath = (id: string) => `/przepisy/${id}/popraw`;
const RESUME = "szkic";

export function EditRecipe() {
  const { id } = useParams<{ id: string }>();
  const isResuming = useSearchParams().has(RESUME);
  const [draft, setDraft] = useState(() => readDraft(id));
  const [isResumed, setIsResumed] = useState(isResuming);

  // Like any other visit, a reload asks first.
  useEffect(() => {
    if (isResuming) window.history.replaceState(null, "", formPath(id));
  }, [isResuming, id]);

  return (
    <ReadingColumn>
      <TopBar back={`/przepisy/${id}`} title="Przepis" />
      <PageHeading>Popraw przepis</PageHeading>
      {!draft ? (
        <SavedRecipeForm id={id} />
      ) : isResumed ? (
        <RecipeForm draftName={id} initial={draft} />
      ) : (
        <div className="mt-6">
          <UnfinishedRecipe
            isEdit
            name={draft.form.name}
            resume={
              <Button icon="edit" onClick={() => setIsResumed(true)}>
                Wróć do przepisu
              </Button>
            }
            onDiscard={() => {
              removeDraft(id);
              setDraft(null);
            }}
          />
        </div>
      )}
    </ReadingColumn>
  );
}

/** Starts with the recipe as it is saved now, and not with a copy from an hour ago. */
function SavedRecipeForm({ id }: { id: string }) {
  const { data: recipe, error, isFetching, refetch } = useRecipeToEdit(id);
  if (recipe) {
    const form = formFromRecipe(recipe);
    const base = { version: recipe.version, fingerprint: fingerprint(form) };
    return <RecipeForm draftName={id} initial={{ form, base, recipeId: id }} />;
  }
  return (
    <div className="mt-6">
      {error ? (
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
    </div>
  );
}

/** The unfinished edit of a recipe on the page of this recipe, if there is one. */
export function UnfinishedEdit({ id }: { id: string }) {
  const [draft, setDraft] = useState(() => readDraft(id));
  if (!draft) return null;
  return (
    <UnfinishedRecipe
      isEdit
      name={draft.form.name}
      resume={
        <ButtonLink icon="edit" href={`${formPath(id)}?${RESUME}`}>
          Wróć do przepisu
        </ButtonLink>
      }
      onDiscard={() => {
        removeDraft(id);
        setDraft(null);
      }}
    />
  );
}
