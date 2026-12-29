"use client";

import type { DishImageRecipe, Photo } from "@przepisy/shared";
import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { photoSources, useRotatePhoto } from "@/lib/photos";
import { useHasCamera } from "@/lib/use-has-camera";
import { type PhotoUploads, usePhotoUploads } from "@/lib/use-photo-uploads";
import type { OfferUndo } from "@/lib/use-undo";
import { Button, IconButton, RoundButton } from "../ui/button";
import { FieldError } from "../ui/field";
import { SectionHeading } from "../ui/headings";
import { Icon } from "../ui/icon";
import { Dialog } from "../ui/modal";
import { RecipeImage } from "../ui/recipe-image";
import { GenerateDishPhoto } from "./generate-dish-photo";
import { useFileInput } from "./photo-picker";
import { UploadPreview, UploadState } from "./upload-state";

/** There is only one place for a photograph of the dish. */
const DISH = "dish";

/** The photograph of the finished dish. A new one is looked at before it is used. */
export function DishPhoto({
  title,
  recipeId,
  imageRecipe,
  photo,
  onChange,
  offerUndo,
  onRotated,
}: {
  /** The name of the recipe. Can still be empty. */
  title: string;
  /** The id of the recipe, or the one that a new recipe will get. */
  recipeId: string;
  /** What a photograph can be generated from. Null while too little is written. */
  imageRecipe: DishImageRecipe | null;
  photo: Photo | null;
  onChange: (photo: Photo | null) => void;
  offerUndo: OfferUndo;
  onRotated: (photo: Photo) => void;
}) {
  const [candidate, setCandidate] = useState<Photo | null>(null);
  const uploads = usePhotoUploads("DISH", (_id, photo) => setCandidate(photo));
  const hasCamera = useHasCamera();
  const camera = useFileInput(pick, { camera: true });
  const gallery = useFileInput(pick);

  function pick([file]: File[]) {
    if (!file) return;
    setCandidate(null);
    uploads.start(DISH, file);
  }

  return (
    <section aria-labelledby="dish-photo" className="flex flex-col gap-4">
      <SectionHeading id="dish-photo">Zdjęcie potrawy</SectionHeading>
      {photo ? (
        <div className="relative aspect-4/3 max-w-md overflow-hidden rounded-tile">
          <RecipeImage
            title={title}
            alt="Wybrane zdjęcie potrawy"
            sizes="28rem"
            {...photoSources(photo)}
          />
          <div className="absolute top-3 right-3">
            <RoundButton
              onPhoto
              label="Usuń zdjęcie potrawy"
              onClick={() => {
                onChange(null);
                offerUndo("Zdjęcie potrawy usunięte.", () => onChange(photo));
              }}
            >
              <Icon name="delete" />
            </RoundButton>
          </div>
        </div>
      ) : (
        <p className="text-small text-ink-secondary">
          Nieobowiązkowe. Możesz je dodać także później, gdy potrawa będzie gotowa.
        </p>
      )}
      <GenerateDishPhoto
        recipeId={recipeId}
        recipe={imageRecipe}
        current={photo}
        onUse={onChange}
      >
        {hasCamera && (
          <Button
            variant="secondary"
            icon="camera"
            aria-label={photo ? "Zrób nowe zdjęcie" : "Zrób zdjęcie potrawy"}
            onClick={camera.open}
          >
            Zrób
          </Button>
        )}
        <Button
          variant="secondary"
          icon="photos"
          aria-label={photo ? "Wybierz inne zdjęcie" : "Wybierz zdjęcie"}
          onClick={gallery.open}
        >
          Wybierz
        </Button>
      </GenerateDishPhoto>
      {camera.input}
      {gallery.input}
      <NewDishPhotoDialog
        candidate={candidate}
        uploads={uploads}
        onPick={pick}
        onRotated={(photo) => {
          setCandidate(photo);
          onRotated(photo);
        }}
        onUse={(photo) => {
          setCandidate(null);
          onChange(photo);
        }}
        onClose={() => {
          uploads.cancel(DISH);
          setCandidate(null);
        }}
      />
    </section>
  );
}

function NewDishPhotoDialog({
  candidate,
  uploads,
  onPick,
  onRotated,
  onUse,
  onClose,
}: {
  /** The new photograph, once it is stored. */
  candidate: Photo | null;
  uploads: PhotoUploads;
  onPick: (files: File[]) => void;
  onRotated: (photo: Photo) => void;
  onUse: (photo: Photo) => void;
  onClose: () => void;
}) {
  const hasCamera = useHasCamera();
  const another = useFileInput(onPick, { camera: hasCamera });
  const rotate = useRotatePhoto(onRotated);
  const upload = uploads.uploads.get(DISH);

  return (
    <Dialog
      open={candidate !== null || upload !== undefined}
      onClose={onClose}
      title="Nowe zdjęcie potrawy"
      actions={
        <>
          {!uploads.hasFailed && (
            <Button
              pending={!candidate || rotate.isPending}
              onClick={() => candidate && onUse(candidate)}
            >
              Użyj tego zdjęcia
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Nie używaj
          </Button>
        </>
      }
    >
      <div className="aspect-4/3 overflow-hidden rounded-tile bg-surface-subtle">
        {candidate ? (
          <RecipeImage
            title=""
            alt="Nowe zdjęcie potrawy"
            sizes="36rem"
            {...photoSources(candidate)}
          />
        ) : (
          upload && <UploadPreview upload={upload} />
        )}
      </div>
      {upload && <UploadState upload={upload} onRetry={() => uploads.retry(DISH)} />}
      <div role="alert" className="empty:hidden">
        {rotate.isError && <FieldError>{errorMessage(rotate.error)}</FieldError>}
      </div>
      <div className="-mx-2 -my-2 flex flex-wrap gap-x-1">
        {candidate && (
          <IconButton
            icon="rotate"
            label={rotate.isPending ? "Obracam…" : "Obróć"}
            aria-disabled={rotate.isPending || undefined}
            onClick={() => !rotate.isPending && rotate.mutate(candidate)}
          />
        )}
        <IconButton
          icon={hasCamera ? "camera" : "photos"}
          label={hasCamera ? "Zrób ponownie" : "Wybierz inne"}
          onClick={another.open}
        />
        {another.input}
      </div>
    </Dialog>
  );
}
