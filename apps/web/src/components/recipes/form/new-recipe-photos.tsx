"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { readDraft, removeDraft, writeDraft } from "@/lib/recipe-drafts";
import { placePhoto, updatePhotos } from "@/lib/recipe-form";
import { uploadProblem, usePhotoUploads } from "@/lib/use-photo-uploads";
import { useUndo } from "@/lib/use-undo";
import { OriginalPhotos } from "../../photos/original-photos";
import { BackButton } from "../../shell/back-button";
import { Button } from "../../ui/button";
import { FieldError } from "../../ui/field";
import { PageHeading } from "../../ui/headings";
import { ActionBar, ReadingColumn } from "../../ui/page";
import { emptyDraft, RESUME_PATH, UnfinishedNewRecipe } from "./new-recipe";

type NewRecipePhotosProps = {
  title: string;
  /** The button that stands out. */
  first: "camera" | "gallery";
};

/** A new recipe that starts with photographs of its original. The form comes after them. */
export function NewRecipePhotos({ title, first }: NewRecipePhotosProps) {
  const [hasDraft, setHasDraft] = useState(() => readDraft("new") !== null);
  return (
    <ReadingColumn>
      <BackButton fallback="/dodaj" />
      <PageHeading>{title}</PageHeading>
      <div className="mt-6">
        {hasDraft ? (
          <UnfinishedNewRecipe onDiscard={() => setHasDraft(false)} />
        ) : (
          <CollectPhotos first={first} />
        )}
      </div>
    </ReadingColumn>
  );
}

function CollectPhotos({ first }: Pick<NewRecipePhotosProps, "first">) {
  const router = useRouter();
  const [draft, setDraft] = useState(emptyDraft);
  const [showProblem, setShowProblem] = useState(false);
  const { offer } = useUndo();
  const { form } = draft;
  const photos = form.originalPhotos;

  const setForm = (change: (current: typeof form) => typeof form) =>
    setDraft((draft) => ({ ...draft, form: change(draft.form) }));
  const uploads = usePhotoUploads("ORIGINAL", (id, photo) =>
    setForm((form) => ({
      ...form,
      originalPhotos: placePhoto(form.originalPhotos, id, photo),
    })),
  );
  const problem = showProblem ? uploadProblem(uploads) : null;

  // The form reads this draft. It also brings the photographs back after an interruption.
  const hasStored = photos.some(({ photo }) => photo !== null);
  useEffect(() => {
    if (hasStored) writeDraft("new", draft);
    else removeDraft("new");
  }, [draft, hasStored]);

  function handleNext() {
    if (uploadProblem(uploads)) setShowProblem(true);
    // "Wstecz" in the form then leads to the ways of adding, which offer the unfinished recipe.
    else router.replace(RESUME_PATH);
  }

  return (
    <>
      <div className="pb-10">
        <OriginalPhotos
          photos={photos}
          onChange={(change) =>
            setForm((form) => ({
              ...form,
              originalPhotos: change(form.originalPhotos),
            }))
          }
          uploads={uploads}
          offerUndo={offer}
          onRotated={(photo) => setForm((form) => updatePhotos(form, [photo]))}
          first={first}
        />
      </div>
      {photos.length > 0 && (
        <ActionBar>
          <div role="alert" className="empty:hidden">
            {problem && <FieldError>{problem}</FieldError>}
          </div>
          <p className="text-secondary text-text-secondary">
            Potem wpiszesz nazwę, składniki i sposób przygotowania.
          </p>
          <Button fullWidth onClick={handleNext}>
            Dalej
          </Button>
        </ActionBar>
      )}
    </>
  );
}
