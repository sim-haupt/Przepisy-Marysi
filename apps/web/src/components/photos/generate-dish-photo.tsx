"use client";

import type { DishImageRecipe, Photo } from "@przepisy/shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { failureMessage, isGenerating, useDishImages } from "@/lib/dish-images";
import { photoSources } from "@/lib/photos";
import { Button, ButtonRow } from "../ui/button";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { FieldError } from "../ui/field";
import { Dialog } from "../ui/modal";
import { RecipeImage } from "../ui/recipe-image";

type GenerateDishPhotoProps = {
  recipeId: string;
  /** Null while the name or the ingredients are missing. */
  recipe: DishImageRecipe | null;
  /** The photograph that the recipe has now. It stays until another one is accepted. */
  current: Photo | null;
  onUse: (photo: Photo) => void;
  /** The buttons for other ways to get a photograph, which share the row. */
  children: ReactNode;
};

/**
 * Asks AI for a photograph of the dish, only when the user presses the button. The result is
 * looked at first. An image that was left without a decision is shown again.
 */
export function GenerateDishPhoto({
  recipeId,
  recipe,
  current,
  onUse,
  children,
}: GenerateDishPhotoProps) {
  const { images, isOffline, start, accept, discard } = useDishImages(recipeId);
  /** Closed at once, also when the API does not answer. */
  const [isClosed, setIsClosed] = useState(false);
  const [isIncomplete, setIsIncomplete] = useState(false);

  // Until a request has an answer, the newest image is not the one that it asks for.
  const newest = start.isPending || start.isError ? undefined : images.at(-1);
  const isWorking = start.isPending || (newest !== undefined && isGenerating(newest));
  const candidate = newest?.photo ?? null;
  const earlier = images.findLast((image) => image !== newest && image.photo !== null);
  /** What "Zachowaj poprzednie zdjęcie" keeps: the last one that the user has seen. */
  const previous = earlier?.photo ?? current;

  const failure = start.isError
    ? errorMessage(start.error)
    : newest?.status === "FAILED"
      ? failureMessage(newest)
      : null;
  const isOpen = !isClosed && (isWorking || candidate !== null || failure !== null);

  const content = useRef<HTMLDivElement>(null);
  const phase = isWorking ? "working" : candidate ? "ready" : "failed";
  useEffect(() => {
    // The pressed button may be gone. The title says what has changed.
    content.current
      ?.closest("dialog")
      ?.querySelector<HTMLElement>("[data-dialog-title]")
      ?.focus();
  }, [phase]);

  function generate() {
    if (start.isPending) return;
    if (!recipe) return setIsIncomplete(true);
    setIsIncomplete(false);
    setIsClosed(false);
    accept.reset();
    start.mutate({ id: crypto.randomUUID(), recipe });
  }

  function close() {
    setIsClosed(true);
    start.reset();
    accept.reset();
    discard.mutate();
  }

  function use(id: string) {
    if (accept.isPending) return;
    accept.mutate(id, {
      onSuccess: (photo) => {
        setIsClosed(true);
        start.reset();
        onUse(photo);
      },
    });
  }

  return (
    <>
      <div className="@container flex flex-col gap-2">
        <ButtonRow>
          {children}
          <Button icon="generate" aria-label="Wygeneruj zdjęcie" onClick={generate}>
            Wygeneruj
          </Button>
        </ButtonRow>
        <div role="alert" className="empty:hidden">
          {isIncomplete && !recipe && (
            <FieldError>
              Najpierw wpisz nazwę przepisu i składniki. Zdjęcie powstanie na ich
              podstawie.
            </FieldError>
          )}
        </div>
      </div>
      <Dialog
        open={isOpen}
        onClose={close}
        title={
          isWorking
            ? "Przygotowuję zdjęcie potrawy…"
            : candidate
              ? "Nowe zdjęcie potrawy"
              : "Nie udało się przygotować zdjęcia"
        }
        actions={
          <>
            {candidate && newest && (
              <Button pending={accept.isPending} onClick={() => use(newest.id)}>
                Użyj tego zdjęcia
              </Button>
            )}
            {!isWorking && (
              <Button
                variant={candidate ? "secondary" : "primary"}
                // With large text on a small phone, the longer label needs the whole width.
                icon={candidate ? undefined : "retry"}
                onClick={generate}
              >
                {candidate ? "Wygeneruj ponownie" : "Spróbuj ponownie"}
              </Button>
            )}
            {previous && (
              <Button
                variant="secondary"
                onClick={() => (earlier ? use(earlier.id) : close())}
              >
                Zachowaj poprzednie zdjęcie
              </Button>
            )}
            <Button variant="secondary" onClick={close}>
              Anuluj
            </Button>
          </>
        }
      >
        {isWorking && <LoadingIndicator>To może chwilę potrwać.</LoadingIndicator>}
        <div ref={content} role="status" className="flex flex-col gap-4 empty:hidden">
          {isWorking && newest?.status === "RETRYABLE" && (
            <p>Na razie się nie udało. Za chwilę spróbuję jeszcze raz.</p>
          )}
          {isWorking && isOffline && (
            <p>Nie ma teraz połączenia. Zdjęcie pokaże się, gdy połączenie wróci.</p>
          )}
        </div>
        {candidate && (
          <div className="aspect-4/3 overflow-hidden rounded-tile bg-surface-subtle">
            <RecipeImage
              title=""
              alt="Nowe zdjęcie potrawy"
              sizes="36rem"
              {...photoSources(candidate)}
            />
          </div>
        )}
        {failure && <ErrorMessage>{failure}</ErrorMessage>}
        <div role="alert" className="empty:hidden">
          {accept.isError && <FieldError>{errorMessage(accept.error)}</FieldError>}
        </div>
        {previous && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="aspect-4/3 w-28 shrink-0 overflow-hidden rounded-tile bg-surface-subtle">
              <RecipeImage title="" alt="" sizes="7rem" {...photoSources(previous)} />
            </div>
            <p className="min-w-0 grow basis-40 text-small text-ink-secondary">
              {earlier
                ? "Poprzednie zdjęcie. Możesz jeszcze do niego wrócić."
                : "Poprzednie zdjęcie. Zostanie, dopóki nie wybierzesz nowego."}
            </p>
          </div>
        )}
      </Dialog>
    </>
  );
}
