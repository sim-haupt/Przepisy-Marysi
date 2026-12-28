"use client";

import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { readDraft, removeDraft, useDrafts, waitingDraftName } from "@/lib/recipe-drafts";
import { fingerprint, formFromRecipe } from "@/lib/recipe-form";
import { useRecipeToEdit } from "@/lib/recipes";
import { TopBar } from "../../shell/top-bar";
import { Button } from "../../ui/button";
import { ErrorMessage, LoadingIndicator } from "../../ui/feedback";
import { PageHeading } from "../../ui/headings";
import { ReadingColumn } from "../../ui/page";
import { KeptRecipe } from "./new-recipe";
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
            waiting={draft.waiting}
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

/** What this device has of a recipe and the cookbook does not, on the page of this recipe. */
export function UnfinishedEdit({ id }: { id: string }) {
  const kept = useDrafts(() => {
    const names = [id, waitingDraftName({ base: null, recipeId: id })];
    return names
      .map((name) => ({ name, draft: readDraft(name) }))
      .find((one) => one.draft !== null);
  }, id);
  if (!kept?.draft) return null;
  return <KeptRecipe kept={{ name: kept.name, draft: kept.draft }} />;
}
