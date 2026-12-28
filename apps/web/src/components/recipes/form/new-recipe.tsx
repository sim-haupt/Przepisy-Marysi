"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { type RecipeDraft, readDraft, removeDraft } from "@/lib/recipe-drafts";
import { emptyForm } from "@/lib/recipe-form";
import { BackButton } from "../../shell/back-button";
import { Button, ButtonLink } from "../../ui/button";
import { PageHeading } from "../../ui/headings";
import { ReadingColumn } from "../../ui/page";
import { RecipeForm } from "./recipe-form";
import { UnfinishedRecipe } from "./unfinished-recipe";

const FORM_PATH = "/dodaj/recznie";
/** Opens the unfinished recipe at once, because the user has just asked for it. */
const RESUME = "szkic";

const emptyDraft = (): RecipeDraft => ({
  form: emptyForm(),
  recipeId: crypto.randomUUID(),
  base: null,
});

export function NewRecipe() {
  const isResuming = useSearchParams().has(RESUME);
  const [draft, setDraft] = useState(() => readDraft("new"));
  const [initial, setInitial] = useState(() =>
    draft ? (isResuming ? draft : null) : emptyDraft(),
  );

  // Like any other visit, a reload asks first.
  useEffect(() => {
    if (isResuming) window.history.replaceState(null, "", FORM_PATH);
  }, [isResuming]);

  return (
    <ReadingColumn>
      <BackButton fallback="/dodaj" />
      <PageHeading>Nowy przepis</PageHeading>
      {initial ? (
        <RecipeForm draftName="new" initial={initial} />
      ) : (
        draft && (
          <div className="mt-6">
            <UnfinishedRecipe
              name={draft.form.name}
              resume={
                <Button icon="edit" onClick={() => setInitial(draft)}>
                  Wróć do przepisu
                </Button>
              }
              onDiscard={() => {
                removeDraft("new");
                setDraft(null);
                setInitial(emptyDraft());
              }}
            />
          </div>
        )
      )}
    </ReadingColumn>
  );
}

/** The unfinished new recipe on other pages, if there is one. */
export function UnfinishedNewRecipe() {
  const [draft, setDraft] = useState(() => readDraft("new"));
  if (!draft) return null;
  return (
    <UnfinishedRecipe
      name={draft.form.name}
      resume={
        <ButtonLink icon="edit" href={`${FORM_PATH}?${RESUME}`}>
          Wróć do przepisu
        </ButtonLink>
      }
      onDiscard={() => {
        removeDraft("new");
        setDraft(null);
      }}
    />
  );
}
