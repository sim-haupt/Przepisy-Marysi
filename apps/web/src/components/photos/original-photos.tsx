"use client";

import { MAX_ORIGINAL_PHOTOS, type Photo } from "@przepisy/shared";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { photoSources, useRotatePhoto } from "@/lib/photos";
import type { PhotoSource } from "@/lib/picked-photos";
import { type Direction, moveLine, type OriginalPhoto } from "@/lib/recipe-form";
import { useHasCamera } from "@/lib/use-has-camera";
import type { PhotoUploads } from "@/lib/use-photo-uploads";
import type { OfferUndo } from "@/lib/use-undo";
import { MoveButtons } from "../recipes/form/line-list";
import { IconButton, RoundButton } from "../ui/button";
import { FieldError } from "../ui/field";
import { Icon } from "../ui/icon";
import { useFileInput, PhotoPicker } from "./photo-picker";
import { PhotoViewer } from "./photo-viewer";
import { UploadPreview, UploadState } from "./upload-state";

type OriginalPhotosProps = {
  photos: OriginalPhoto[];
  onChange: (change: (photos: OriginalPhoto[]) => OriginalPhoto[]) => void;
  uploads: PhotoUploads;
  offerUndo: OfferUndo;
  /** A photograph was turned and has new addresses. */
  onRotated?: (photo: Photo) => void;
  /**
   * Collects photographs for reading. Only the way that the user has chosen is offered, and each
   * photograph is so large that one can see whether it is sharp.
   */
  source?: PhotoSource;
  /** The recipe is saved already. Its photographs can then only be replaced and removed. */
  isSaved?: boolean;
  /** Gives files that were chosen on the page before, and gives them only once. */
  takePicked?: () => File[];
};

/** The pages of an original recipe: adding, ordering, turning, replacing and removing them. */
export function OriginalPhotos({
  photos,
  onChange,
  uploads,
  offerUndo,
  onRotated,
  source,
  isSaved = false,
  takePicked,
}: OriginalPhotosProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [tooMany, setTooMany] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  /** A selector of what gets the focus once the next change is on the screen. */
  const focusNext = useRef<string>(null);

  useEffect(() => {
    if (!focusNext.current) return;
    list.current?.querySelector<HTMLElement>(focusNext.current)?.focus();
    focusNext.current = null;
  });

  function add(files: File[]) {
    const free = MAX_ORIGINAL_PHOTOS - photos.length;
    setTooMany(files.length > free);
    const added = files.slice(0, free).map((file) => ({ id: crypto.randomUUID(), file }));
    onChange((photos) => [...photos, ...added.map(({ id }) => ({ id, photo: null }))]);
    for (const { id, file } of added) uploads.start(id, file);
    if (added.length > 0) setAnnouncement(`Wybrane zdjęcia: ${added.length}.`);
  }

  const addPicked = useEffectEvent(() => {
    const files = takePicked?.() ?? [];
    if (files.length > 0) add(files);
  });
  useEffect(() => {
    // Not at once: in development, React mounts twice, and the first time ends all uploads.
    const timer = setTimeout(() => addPicked());
    return () => clearTimeout(timer);
  }, []);

  function remove(item: OriginalPhoto) {
    const index = photos.indexOf(item);
    const file = uploads.uploads.get(item.id)?.file;
    const neighbour = photos[index + 1] ?? photos[index - 1];
    focusNext.current = neighbour ? `[data-photo="${neighbour.id}"] button` : "button";
    uploads.cancel(item.id);
    setTooMany(false);
    onChange((photos) => photos.filter((photo) => photo.id !== item.id));
    offerUndo("Zdjęcie usunięte.", () => {
      onChange((photos) => photos.toSpliced(index, 0, item));
      if (file) uploads.start(item.id, file);
    });
  }

  function moveItem(item: OriginalPhoto, direction: Direction) {
    const moved = moveLine(photos, item.id, direction);
    onChange(() => moved);
    focusNext.current = `[data-photo="${item.id}"] [data-move="${direction}"]`;
    setAnnouncement(`Strona ${moved.indexOf(item) + 1} z ${moved.length}`);
  }

  const stored = photos.flatMap(({ photo }) => photo ?? []);
  const openIndex = stored.findIndex((photo) => photo.id === openId);

  return (
    <div ref={list} className="flex flex-col gap-5">
      {!isSaved && (
        <p>
          Jeśli przepis zajmuje kilka stron, dodaj wszystkie zdjęcia w odpowiedniej
          kolejności.
        </p>
      )}
      {photos.length > 0 && (
        <ol aria-label="Zdjęcia przepisu" className="flex flex-col gap-4">
          {photos.map((item, index) => (
            <PhotoItem
              key={item.id}
              item={item}
              index={index}
              count={photos.length}
              uploads={uploads}
              source={source}
              isSaved={isSaved}
              onOpen={() => setOpenId(item.photo?.id ?? null)}
              onRemove={() => remove(item)}
              onMove={(direction) => moveItem(item, direction)}
              onRotated={onRotated}
            />
          ))}
        </ol>
      )}
      {uploads.isBusy && (
        <p className="font-medium">
          Zostań na tej stronie, aż wszystkie zdjęcia się dodadzą.
        </p>
      )}
      <div role="alert" className="empty:hidden">
        {tooMany && (
          <FieldError>
            {`Jeden przepis może mieć najwyżej ${MAX_ORIGINAL_PHOTOS} zdjęć. Pozostałych nie dodano.`}
          </FieldError>
        )}
      </div>
      {photos.length < (isSaved ? 1 : MAX_ORIGINAL_PHOTOS) && (
        <PhotoPicker
          multiple
          onPick={add}
          only={source}
          first={photos.length > 0 ? "none" : source}
          cameraLabel={photos.length > 0 ? "Zrób kolejne zdjęcie" : "Zrób zdjęcie"}
          galleryLabel={photos.length > 0 ? "Wybierz kolejne zdjęcia" : "Wybierz zdjęcia"}
        />
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <PhotoViewer
        photos={stored}
        index={openIndex < 0 ? null : openIndex}
        onChange={(index) => setOpenId(index === null ? null : stored[index]!.id)}
      />
    </div>
  );
}

function PhotoItem({
  item: { id, photo },
  index,
  count,
  uploads,
  source,
  isSaved,
  onOpen,
  onRemove,
  onMove,
  onRotated,
}: {
  item: OriginalPhoto;
  index: number;
  count: number;
  uploads: PhotoUploads;
  source?: PhotoSource;
  isSaved: boolean;
  onOpen: () => void;
  onRemove: () => void;
  onMove: (direction: Direction) => void;
  onRotated?: (photo: Photo) => void;
}) {
  const isLarge = source !== undefined;
  /** The controls lie on the photograph, and there are only two. */
  const isSimple = isLarge || isSaved;
  const hasCamera = useHasCamera();
  const takesPhoto = source ? source === "camera" : hasCamera;
  const replacement = useFileInput(([file]) => file && uploads.start(id, file), {
    camera: takesPhoto,
  });
  const rotate = useRotatePhoto((photo) => onRotated?.(photo));
  const upload = uploads.uploads.get(id);
  const name = `Strona ${index + 1}`;
  const replaceLabel = takesPhoto ? "Zrób ponownie" : "Zamień";
  const isReady = photo !== null && !upload;

  return (
    <li
      data-photo={id}
      className={`flex flex-col gap-3 rounded-card surface-card p-4 ${isSaved ? "max-w-xs" : ""}`}
    >
      <div className="relative flex flex-wrap items-start gap-4">
        <div
          className={`shrink-0 overflow-hidden rounded-tile bg-surface-subtle ${isLarge ? "h-[min(60dvh,36rem)] w-full" : isSaved ? "aspect-3/4 w-full" : "aspect-3/4 w-28"}`}
        >
          {upload ? (
            <UploadPreview upload={upload} />
          ) : (
            photo && (
              <button
                type="button"
                aria-label={`Powiększ: ${name}`}
                onClick={onOpen}
                className="size-full cursor-zoom-in focus-visible:-outline-offset-3"
              >
                {/* Private photographs come from the API with a cookie, as in RecipeImage. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  {...photoSources(photo)}
                  sizes={
                    isLarge
                      ? "(min-width: 50rem) 46rem, 100vw"
                      : isSaved
                        ? "20rem"
                        : "7rem"
                  }
                  alt=""
                  className={`size-full object-contain ${rotate.isPending ? "opacity-50" : ""}`}
                />
              </button>
            )
          )}
        </div>
        {isSimple && (
          <div className="absolute top-3 right-3 flex gap-2">
            <RoundButton
              onPhoto
              label={`${replaceLabel}: ${name}`}
              onClick={replacement.open}
            >
              <Icon name={takesPhoto ? "camera" : "photos"} />
            </RoundButton>
            <RoundButton onPhoto label={`Usuń: ${name}`} onClick={onRemove}>
              <Icon name="delete" />
            </RoundButton>
          </div>
        )}
        <div className="flex min-w-0 grow basis-40 flex-col gap-2 empty:hidden">
          {(count > 1 || !isSaved) && (
            <p data-page className="font-medium">
              {count > 1 ? `${name} z ${count}` : name}
            </p>
          )}
          {upload && <UploadState upload={upload} onRetry={() => uploads.retry(id)} />}
          {rotate.isPending && (
            <p role="status" className="text-small text-ink-secondary">
              Obracam zdjęcie…
            </p>
          )}
          {rotate.isError && (
            <div role="alert">
              <FieldError>{errorMessage(rotate.error)}</FieldError>
            </div>
          )}
        </div>
      </div>
      {!isSimple && (
        <div className="-mx-2 flex flex-wrap gap-x-1">
          {isReady && (
            <>
              <IconButton icon="zoom-in" label="Powiększ" about={name} onClick={onOpen} />
              <IconButton
                icon="rotate"
                label="Obróć"
                about={name}
                aria-disabled={rotate.isPending || undefined}
                onClick={() => !rotate.isPending && rotate.mutate(photo)}
              />
            </>
          )}
          <IconButton
            icon={takesPhoto ? "camera" : "photos"}
            label={replaceLabel}
            about={name}
            onClick={replacement.open}
          />
          <IconButton icon="delete" label="Usuń" about={name} onClick={onRemove} />
        </div>
      )}
      {replacement.input}
      {count > 1 && !isSaved && (
        <MoveButtons
          what={name}
          canMove={(direction) => (direction === "up" ? index > 0 : index < count - 1)}
          onMove={onMove}
        />
      )}
    </li>
  );
}
