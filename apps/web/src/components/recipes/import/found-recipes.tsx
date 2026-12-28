"use client";

import type { Recognition, RecognitionDraft, SimilarDraft } from "@przepisy/shared";
import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { ApiError } from "@/lib/api/client";
import {
  isOpen,
  mergeRecipes,
  photosOf,
  readDoubts,
  type ReviewedPart,
  startOfReview,
} from "@/lib/import-review";
import { photoSources, renewPhotos } from "@/lib/photos";
import { readDraft, reviewDraftName } from "@/lib/recipe-drafts";
import {
  draftPath,
  useExcludeDraft,
  usePublishDrafts,
  useRecognition,
} from "@/lib/recognitions";
import { toRecipeInput } from "@/lib/recipe-form";
import { useReplaceRecipes } from "@/lib/use-replace-recipes";
import { recipeCountText } from "../../labels/label-texts";
import { Button, ButtonLink } from "../../ui/button";
import { Checkbox } from "../../ui/choice";
import { FieldError } from "../../ui/field";
import { PageHeading } from "../../ui/headings";
import { Icon, type IconName } from "../../ui/icon";
import { Dialog } from "../../ui/modal";
import { ActionBar, ReadingColumn } from "../../ui/page";
import { useToast } from "../../ui/toast";
import { Remarks } from "./review-intro";
import { SimilarDraftsDialog } from "./similar-drafts-dialog";

/** What a recipe looks like now, with corrections that exist only on this device. */
function look(recognition: Recognition, draft: RecognitionDraft) {
  const local =
    draft.status === "PENDING_REVIEW" ? readDraft(reviewDraftName(draft.id)) : null;
  const now = local ?? startOfReview(recognition, draft);
  const recipe = toRecipeInput(now.form);
  return {
    draft,
    name: recipe.name || "Przepis bez nazwy",
    ingredients: recipe.ingredientGroups
      .flatMap((group) => group.ingredients)
      .slice(0, 3)
      .map(({ text }) => text)
      .join(", "),
    photos: photosOf(recognition, draft.photoIds),
    // Later corrections were not checked and must not be passed over.
    isReviewed: draft.review !== null && local === null,
  };
}

type Look = ReturnType<typeof look>;

function statusOf({ draft, isReviewed }: Look): { text: string; icon: IconName } {
  if (draft.status === "SAVED") return { text: "Zapisany w książce", icon: "success" };
  if (draft.status === "DISCARDED") return { text: "Pominięty", icon: "close" };
  return isReviewed
    ? { text: "Sprawdzony, jeszcze niezapisany", icon: "check" }
    : { text: "Do sprawdzenia", icon: "warning" };
}

/** Several recipes from the same photographs or text. Each one is checked by itself. */
export function FoundRecipes({ recognition }: { recognition: Recognition }) {
  const { id, warnings, drafts } = recognition;
  const showToast = useToast();
  const publish = usePublishDrafts(id);
  const { refetch } = useRecognition(id);
  const [similar, setSimilar] = useState<{ ids: string[]; found: SimilarDraft[] } | null>(
    null,
  );
  const [isMerging, setIsMerging] = useState(false);

  const recipes = drafts.map((draft) => look(recognition, draft));
  const pending = recipes.filter(({ draft }) => draft.status === "PENDING_REVIEW");
  const reviewed = pending.filter(({ isReviewed }) => isReviewed);

  function handleSave(draftIds: string[], allowSimilar = false) {
    if (publish.isPending) return;
    setSimilar(null);
    publish.mutate(
      { draftIds, allowSimilar },
      {
        onSuccess: (result) => {
          if (result.status === "similar") {
            setSimilar({ ids: draftIds, found: result.similar });
          } else {
            showToast({
              message:
                draftIds.length === 1
                  ? "Przepis został zapisany."
                  : "Przepisy zostały zapisane.",
            });
          }
        },
        // It was changed on another device or in another window.
        onError: (error) => {
          if (error instanceof ApiError && error.code === "VERSION_CONFLICT")
            void refetch();
        },
      },
    );
  }

  return (
    <ReadingColumn>
      <PageHeading>Znaleziono {recipeCountText(drafts.length)}</PageHeading>
      <div className="mt-6 flex flex-col gap-6 pb-10">
        <p>
          {pending.length > 0
            ? "Sprawdź każdy przepis. Do książki trafią tylko te, które zapiszesz."
            : "Wszystko gotowe. Nic tu już nie czeka."}
        </p>
        {warnings.length > 0 && <Remarks remarks={warnings} />}
        <ul aria-label="Znalezione przepisy" className="flex flex-col gap-4">
          {recipes.map((recipe) => (
            <FoundRecipe
              key={recipe.draft.id}
              recognition={recognition}
              recipe={recipe}
              isSaving={
                publish.isPending && publish.variables.draftIds.includes(recipe.draft.id)
              }
              onSave={() => handleSave([recipe.draft.id])}
            />
          ))}
        </ul>
        {pending.length > 1 && (
          <div className="-ml-3">
            <Button variant="text" icon="merge" onClick={() => setIsMerging(true)}>
              To jeden przepis? Połącz
            </Button>
          </div>
        )}
        {pending.length === 0 && (
          <ButtonLink icon="recipe" href="/">
            Zobacz przepisy
          </ButtonLink>
        )}
      </div>
      {(reviewed.length > 1 || publish.isError) && (
        <ActionBar>
          <div role="alert" className="empty:hidden">
            {publish.isError && <FieldError>{errorMessage(publish.error)}</FieldError>}
          </div>
          {reviewed.length > 1 && (
            <Button
              fullWidth
              pending={publish.isPending}
              onClick={() => handleSave(reviewed.map(({ draft }) => draft.id))}
            >
              {publish.isPending
                ? "Zapisuję…"
                : `Zapisz wszystkie sprawdzone (${reviewed.length})`}
            </Button>
          )}
        </ActionBar>
      )}
      <SimilarDraftsDialog
        similar={similar?.found ?? null}
        onSaveAnyway={() => similar && handleSave(similar.ids, true)}
        onClose={() => setSimilar(null)}
      />
      <MergeDialog
        recognition={recognition}
        recipes={pending}
        isOpen={isMerging}
        onClose={() => setIsMerging(false)}
      />
    </ReadingColumn>
  );
}

function FoundRecipe({
  recognition,
  recipe,
  isSaving,
  onSave,
}: {
  recognition: Recognition;
  recipe: Look;
  isSaving: boolean;
  onSave: () => void;
}) {
  const { draft, name, ingredients, photos, isReviewed } = recipe;
  const exclude = useExcludeDraft(recognition.id);
  const status = statusOf(recipe);
  const isPending = draft.status === "PENDING_REVIEW";
  const isUnchecked = isPending && !isReviewed;
  const pages = photos
    .map((photo) => recognition.photoIds.indexOf(photo.id) + 1)
    .filter((page) => page > 0);
  const change = (isExcluded: boolean) => () =>
    exclude.mutate({ draftId: draft.id, isExcluded });

  return (
    <li className="flex flex-col gap-4 rounded-control border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start gap-4">
        {photos[0] && (
          <div className="aspect-3/4 w-20 shrink-0 overflow-hidden rounded-image border border-border bg-linen">
            {/* Private photographs come from the API with a cookie, as in RecipeImage. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              {...photoSources(photos[0])}
              sizes="5rem"
              alt=""
              className="size-full object-cover"
            />
          </div>
        )}
        <div className="flex min-w-0 grow basis-40 flex-col gap-1">
          <h2 className="font-heading text-recipe font-semibold">{name}</h2>
          <p
            className={`flex items-center gap-2 font-bold ${isUnchecked ? "text-warning" : draft.status === "DISCARDED" ? "text-text-secondary" : "text-primary"}`}
          >
            <Icon name={status.icon} />
            {status.text}
          </p>
          {ingredients && <p className="line-clamp-2">{ingredients}</p>}
          {recognition.photoIds.length > 1 && pages.length > 0 && (
            <p className="text-secondary text-text-secondary">
              {pages.length > 1 ? "Strony" : "Strona"}: {pages.join(", ")}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {isUnchecked && (
          <ButtonLink icon="edit" href={draftPath(recognition.id, draft.id)}>
            Sprawdź przepis
          </ButtonLink>
        )}
        {isPending && isReviewed && (
          <>
            <Button pending={isSaving} onClick={onSave}>
              {isSaving ? "Zapisuję…" : "Zapisz przepis"}
            </Button>
            <ButtonLink
              variant="secondary"
              icon="edit"
              href={draftPath(recognition.id, draft.id)}
            >
              Popraw
            </ButtonLink>
          </>
        )}
        {isPending && (
          <Button variant="text" pending={exclude.isPending} onClick={change(true)}>
            Nie dodawaj
          </Button>
        )}
        {draft.status === "SAVED" && draft.recipeId && (
          <ButtonLink
            variant="secondary"
            icon="recipe"
            href={`/przepisy/${draft.recipeId}`}
          >
            Zobacz przepis
          </ButtonLink>
        )}
        {draft.status === "DISCARDED" && (
          <Button
            variant="secondary"

            pending={exclude.isPending}
            onClick={change(false)}
          >
            Przywróć
          </Button>
        )}
      </div>
      <div role="alert" className="empty:hidden">
        {exclude.isError && <FieldError>{errorMessage(exclude.error)}</FieldError>}
      </div>
    </li>
  );
}

/** The recipe as it is now, with the photograph of the dish if the review has one. */
async function toPart(
  recognition: Recognition,
  draft: RecognitionDraft,
): Promise<ReviewedPart> {
  const local = readDraft(reviewDraftName(draft.id));
  const dishPhotoId = draft.review?.dishPhotoId;
  const [dishPhoto] =
    !local && dishPhotoId
      ? await renewPhotos([dishPhotoId], new AbortController().signal)
      : [];
  const now = local ?? startOfReview(recognition, draft, dishPhoto);
  return {
    form: now.form,
    open: readDoubts(draft.content, now).filter(isOpen),
    arePhotosUnclear: draft.content.problems.includes("PHOTOS_UNCLEAR"),
  };
}

function MergeDialog({
  recognition,
  recipes,
  isOpen,
  onClose,
}: {
  recognition: Recognition;
  recipes: Look[];
  isOpen: boolean;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const replace = useReplaceRecipes(recognition.id);
  const isBusy = isPreparing || replace.isPending;
  // Only recipes that are still there.
  const drafts = recipes
    .map(({ draft }) => draft)
    .filter(({ id }) => chosen.includes(id));

  function handleClose() {
    setChosen([]);
    setProblem(null);
    onClose();
  }

  async function handleMerge() {
    if (isBusy) return;
    if (drafts.length < 2) return setProblem("Zaznacz co najmniej dwa przepisy.");
    setProblem(null);
    setIsPreparing(true);
    try {
      const parts = await Promise.all(drafts.map((draft) => toPart(recognition, draft)));
      replace.mutate(
        {
          drafts,
          makeParts: () => [mergeRecipes(parts)],
          key: JSON.stringify(drafts.map(({ id }) => id)),
        },
        { onDone: handleClose },
      );
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setIsPreparing(false);
    }
  }

  return (
    <Dialog
      open={isOpen}
      onClose={handleClose}
      title="Połącz przepisy"
      actions={
        <>
          <Button pending={isBusy} onClick={() => void handleMerge()}>
            {isBusy ? "Łączę…" : "Połącz w jeden"}
          </Button>
          <Button variant="secondary" onClick={handleClose}>
            Zostaw osobno
          </Button>
        </>
      }
    >
      <p>Zaznacz części, które są jednym przepisem. Potem sprawdzisz całość.</p>
      <div>
        {recipes.map(({ draft, name, ingredients }) => (
          <Checkbox
            key={draft.id}
            label={name}
            description={ingredients}
            checked={chosen.includes(draft.id)}
            onChange={({ target }) =>
              setChosen((chosen) =>
                target.checked
                  ? [...chosen, draft.id]
                  : chosen.filter((id) => id !== draft.id),
              )
            }
          />
        ))}
      </div>
      <div role="alert" className="empty:hidden">
        {(problem ?? replace.error) && (
          <FieldError>{problem ?? errorMessage(replace.error)}</FieldError>
        )}
      </div>
    </Dialog>
  );
}
