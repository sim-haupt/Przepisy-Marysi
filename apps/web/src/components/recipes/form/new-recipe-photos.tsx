"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { readDraft, removeDraft, writeDraft } from "@/lib/recipe-drafts";
import { placePhoto, updatePhotos } from "@/lib/recipe-form";
import { importPath, useStartRecognition } from "@/lib/recognitions";
import { uploadProblem, usePhotoUploads } from "@/lib/use-photo-uploads";
import { LOST_PHOTOS, useStoredPhotos } from "@/lib/use-stored-photos";
import { useUndo } from "@/lib/use-undo";
import { OriginalPhotos } from "../../photos/original-photos";
import { TopBar } from "../../shell/top-bar";
import { Button } from "../../ui/button";
import { FieldError } from "../../ui/field";
import { PageHeading } from "../../ui/headings";
import { ConfirmDialog } from "../../ui/modal";
import { ActionBar, ReadingColumn } from "../../ui/page";
import { emptyDraft, RESUME_PATH } from "./new-recipe";

type NewRecipePhotosProps = {
  title: string;
  /** The button that stands out. */
  first: "camera" | "gallery";
};

/** Photographs of an original recipe. The AI reads them, or the user copies them by hand. */
export function NewRecipePhotos({ title, first }: NewRecipePhotosProps) {
  const router = useRouter();
  // Photographs that were not sent yet are here again, whichever page they were added on.
  const [draft, setDraft] = useState(() => readDraft("photos") ?? emptyDraft());
  const [showProblem, setShowProblem] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [isFull, setIsFull] = useState(false);
  const isLeaving = useRef(false);
  const start = useStartRecognition();
  const isBusy = start.isPending || start.isSuccess;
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
  const lostPhotos = useStoredPhotos(form, setForm);
  const problem = showProblem ? uploadProblem(uploads) : null;

  const hasStored = photos.some(({ photo }) => photo !== null);
  useEffect(() => {
    if (isLeaving.current) return;
    if (hasStored) writeDraft("photos", draft);
    else removeDraft("photos");
  }, [draft, hasStored]);

  /** The photographs are safe somewhere else now. "Wstecz" then leads to the ways of adding. */
  function leave(path: string) {
    isLeaving.current = true;
    removeDraft("photos");
    router.replace(path);
  }

  function handleRead() {
    if (uploadProblem(uploads)) return setShowProblem(true);
    start.mutate(
      { kind: "photos", photoIds: photos.flatMap(({ photo }) => photo?.id ?? []) },
      { onSuccess: ({ id }) => leave(importPath(id)) },
    );
  }

  function handleType() {
    if (isBusy) return;
    if (uploadProblem(uploads)) return setShowProblem(true);
    if (readDraft("new")) return setIsAsking(true);
    startTyping();
  }

  function startTyping() {
    if (writeDraft("new", draft)) return leave(RESUME_PATH);
    setIsAsking(false);
    setIsFull(true);
  }

  return (
    <ReadingColumn>
      <TopBar back="/dodaj" title="Dodaj przepis" />
      <PageHeading>{title}</PageHeading>
      <div className="mt-6 pb-10">
        {lostPhotos && (
          <div role="alert" className="mb-4">
            <FieldError>{LOST_PHOTOS}</FieldError>
          </div>
        )}
        <OriginalPhotos
          largePreviews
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
          <div role="alert" className="flex flex-col gap-2 empty:hidden">
            {problem && <FieldError>{problem}</FieldError>}
            {isFull && (
              <FieldError>
                Na tym urządzeniu brakuje miejsca. Usuń z niego niepotrzebne pliki i
                spróbuj ponownie.
              </FieldError>
            )}
            {start.isError && <FieldError>{errorMessage(start.error)}</FieldError>}
          </div>
          <Button fullWidth pending={isBusy} onClick={handleRead}>
            {isBusy ? "Wysyłam zdjęcia…" : "Odczytaj przepis"}
          </Button>
          <Button variant="text" onClick={handleType}>
            Wpisz ręcznie
          </Button>
        </ActionBar>
      )}
      <ConfirmDialog
        open={isAsking}
        onClose={() => setIsAsking(false)}
        title="Masz już niedokończony przepis"
        confirmLabel="Usuń go i zacznij nowy"
        cancelLabel="Zostaw przepis"
        destructive
        onConfirm={startTyping}
      >
        Jeśli zaczniesz nowy, tamtego nie da się odzyskać. Możesz do niego wrócić na
        stronie „Dodaj przepis”.
      </ConfirmDialog>
    </ReadingColumn>
  );
}
