"use client";

import type { Recognition, RecognitionDraft } from "@przepisy/shared";
import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { isTyped, startOfReview } from "@/lib/import-review";
import { useDishPhoto } from "@/lib/photos";
import { readDraft, reviewDraftName } from "@/lib/recipe-drafts";
import { Button } from "../../ui/button";
import { ErrorMessage, LoadingIndicator } from "../../ui/feedback";
import { PageHeading } from "../../ui/headings";
import { RecipeForm } from "../form/recipe-form";

type ReviewRecipeProps = { recognition: Recognition; draft: RecognitionDraft };

/** The usual form with what the AI has read. Only "Zapisz przepis" makes it a recipe. */
export function ReviewRecipe(props: ReviewRecipeProps) {
  const { draft } = props;
  // It belongs to the review only, so the import does not bring it.
  const { data, error, isFetching, refetch } = useDishPhoto(
    draft.review?.dishPhotoId ?? null,
  );
  return (
    <div className="@container">
      <div className="mx-auto max-w-3xl @min-[52rem]:max-w-none">
        <PageHeading>{isTyped(draft) ? "Wpisz przepis" : "Sprawdź przepis"}</PageHeading>
      </div>
      {data !== undefined ? (
        <Form {...props} dishPhoto={data} />
      ) : (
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
      )}
    </div>
  );
}

function Form({
  recognition,
  draft,
  dishPhoto,
}: ReviewRecipeProps & { dishPhoto: Parameters<typeof startOfReview>[2] }) {
  const name = reviewDraftName(draft.id);
  // Corrections that are not saved yet come back by themselves: this page is their place.
  const [{ start, initial }] = useState(() => {
    const start = startOfReview(recognition, draft, dishPhoto);
    return { start, initial: readDraft(name) ?? start };
  });
  return (
    <RecipeForm
      draftName={name}
      initial={initial}
      review={{ recognition, draft, start }}
    />
  );
}
