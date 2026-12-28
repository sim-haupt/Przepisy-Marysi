"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  type NamedDraft,
  readDraft,
  readKeptRecipes,
  type RecipeDraft,
  removeDraft,
  useDrafts,
  waitingDraftName,
} from "@/lib/recipe-drafts";
import { emptyForm } from "@/lib/recipe-form";
import { TopBar } from "../../shell/top-bar";
import { Button, ButtonLink } from "../../ui/button";
import { PageHeading } from "../../ui/headings";
import { ReadingColumn } from "../../ui/page";
import { RecipeForm } from "./recipe-form";
import { UnfinishedRecipe } from "./unfinished-recipe";

const FORM_PATH = "/dodaj/recznie";
/** Opens the unfinished recipe at once, because the user has just asked for it. */
const RESUME = "szkic";
export const RESUME_PATH = `${FORM_PATH}?${RESUME}`;
/** Names a new recipe that was saved without a connection. */
const WAITING = "czeka";

export const emptyDraft = (): RecipeDraft => ({
  form: emptyForm(),
  recipeId: crypto.randomUUID(),
  base: null,
});

export function NewRecipe() {
  const waitingId = useSearchParams().get(WAITING);
  return (
    <ReadingColumn>
      <TopBar back="/dodaj" title="Dodaj przepis" />
      <PageHeading>Nowy przepis</PageHeading>
      {waitingId ? <WaitingNewRecipe key={waitingId} id={waitingId} /> : <OneNewRecipe />}
    </ReadingColumn>
  );
}

/** A new recipe that waits for a connection, opened to change it or to decide about it. */
function WaitingNewRecipe({ id }: { id: string }) {
  const router = useRouter();
  const name = waitingDraftName({ base: null, recipeId: id });
  const [draft] = useState(() => readDraft(name));
  useEffect(() => {
    // It has been saved in the meantime.
    if (!draft) router.replace(`/przepisy/${id}`);
  }, [draft, id, router]);
  return draft && <RecipeForm draftName={name} initial={draft} />;
}

function OneNewRecipe() {
  const isResuming = useSearchParams().has(RESUME);
  const [draft, setDraft] = useState(() => readDraft("new"));
  const [initial, setInitial] = useState(() =>
    draft ? (isResuming ? draft : null) : emptyDraft(),
  );

  // Like any other visit, a reload asks first.
  useEffect(() => {
    if (isResuming) window.history.replaceState(null, "", FORM_PATH);
  }, [isResuming]);

  if (initial) return <RecipeForm draftName="new" initial={initial} />;
  return (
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
  );
}

/** The unfinished new recipe on other pages, if there is one. */
export function UnfinishedNewRecipe({ onDiscard }: { onDiscard?: () => void }) {
  const [draft, setDraft] = useState(() => readDraft("new"));
  if (!draft) return null;
  return (
    <UnfinishedRecipe
      name={draft.form.name}
      resume={
        <ButtonLink icon="edit" href={RESUME_PATH}>
          Wróć do przepisu
        </ButtonLink>
      }
      onDiscard={() => {
        removeDraft("new");
        setDraft(null);
        onDiscard?.();
      }}
    />
  );
}

/** The form of a recipe that is kept on this device. */
export const keptRecipePath = ({ draft }: NamedDraft) =>
  draft.base
    ? `/przepisy/${draft.recipeId}/popraw?${RESUME}`
    : `${FORM_PATH}?${WAITING}=${draft.recipeId}`;

/** One recipe that was saved without a connection, or changed since and not saved again. */
export function KeptRecipe({ kept }: { kept: NamedDraft }) {
  const { name, draft } = kept;
  return (
    <UnfinishedRecipe
      isEdit={draft.base !== null}
      waiting={draft.waiting}
      name={draft.form.name}
      resume={
        <ButtonLink
          variant={draft.waiting && !draft.waiting.problem ? "secondary" : "primary"}
          icon="edit"
          href={keptRecipePath(kept)}
        >
          {!draft.waiting
            ? "Wróć do przepisu"
            : draft.waiting.problem
              ? "Otwórz i zdecyduj"
              : "Popraw przepis"}
        </ButtonLink>
      }
      onDiscard={() => removeDraft(name)}
    />
  );
}

/** All recipes that only this device has. */
export function KeptRecipes() {
  const kept = useDrafts(readKeptRecipes);
  return kept.map((one) => <KeptRecipe key={one.name} kept={one} />);
}
