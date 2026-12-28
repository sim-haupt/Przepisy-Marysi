"use client";

import type { TrashedRecipe } from "@przepisy/shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { dayText, timeLeftText } from "@/lib/count-texts";
import { photoSources } from "@/lib/photos";
import { useDeleteForever, useRestoreRecipe, useTrash } from "@/lib/trash";
import { Button } from "./ui/button";
import { EmptyState, ErrorMessage, LoadingIndicator } from "./ui/feedback";
import { FieldError } from "./ui/field";
import { PageHeading } from "./ui/headings";
import { ConfirmDialog } from "./ui/modal";
import { RecipeImage } from "./ui/recipe-image";
import { useToast } from "./ui/toast";

/** Deleted recipes, which can be brought back for 30 days. */
export function Trash() {
  const { data: recipes, error, isFetching, refetch } = useTrash();
  const showToast = useToast();
  const restore = useRestoreRecipe();
  const remove = useDeleteForever();
  const [asked, setAsked] = useState<TrashedRecipe | null>(null);
  const heading = useRef<HTMLDivElement>(null);
  const hasLost = useRef(false);

  // The pressed button has left together with its recipe. The heading can only take the focus
  // once the dialog has closed.
  const count = recipes?.length;
  useEffect(() => {
    if (asked || !hasLost.current) return;
    hasLost.current = false;
    heading.current?.focus({ preventScroll: true });
  }, [asked, count]);

  function handleRestore(recipe: TrashedRecipe) {
    hasLost.current = true;
    restore.mutate(recipe, {
      onSuccess: () =>
        showToast({ message: `Przepis „${recipe.name}” został przywrócony.` }),
      onError: () => (hasLost.current = false),
    });
  }

  function handleRemove(recipe: TrashedRecipe) {
    remove.mutate(recipe, {
      onSuccess: () => {
        hasLost.current = true;
        setAsked(null);
        showToast({ message: `Przepis „${recipe.name}” został usunięty na zawsze.` });
      },
    });
  }

  let content: ReactNode;
  if (recipes?.length === 0) {
    content = (
      <EmptyState title="Kosz jest pusty.">
        Tutaj trafiają przepisy, które przeniesiesz do kosza.
      </EmptyState>
    );
  } else if (recipes) {
    content = (
      <ul aria-label="Przepisy w koszu" className="flex flex-col gap-4">
        {recipes.map((recipe) => (
          <li
            key={recipe.id}
            className="flex flex-col gap-4 rounded-card surface-card p-4 md:p-5"
          >
            <Row
              recipe={recipe}
              isRestoring={restore.isPending && restore.variables.id === recipe.id}
              error={
                restore.isError && restore.variables.id === recipe.id
                  ? restore.error
                  : undefined
              }
              onRestore={() => {
                if (!restore.isPending) handleRestore(recipe);
              }}
              onRemove={() => {
                remove.reset();
                setAsked(recipe);
              }}
            />
          </li>
        ))}
      </ul>
    );
  } else if (error) {
    content = (
      <ErrorMessage
        title="Nie udało się otworzyć kosza."
        action={
          <Button
            variant="secondary"
            icon="retry"
            pending={isFetching}
            onClick={() => void refetch()}
          >
            Spróbuj ponownie
          </Button>
        }
      >
        {errorMessage(error)}
      </ErrorMessage>
    );
  } else content = <LoadingIndicator>Otwieram kosz…</LoadingIndicator>;

  return (
    <>
      <div ref={heading} tabIndex={-1} className="outline-none">
        <PageHeading>Kosz</PageHeading>
      </div>
      <p className="mt-4 mb-6">
        Usunięte przepisy czekają tu 30 dni. Potem znikają na zawsze.
      </p>
      {/* The space below lets the last row move out from under a notification. */}
      <div className="pb-32">{content}</div>
      <ConfirmDialog
        open={asked !== null}
        onClose={() => {
          if (!remove.isPending) setAsked(null);
        }}
        title={`Usunąć „${asked?.name ?? ""}” na zawsze?`}
        confirmLabel={remove.isPending ? "Usuwam…" : "Usuń na zawsze"}
        cancelLabel="Zostaw w koszu"
        destructive
        pending={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : undefined}
        onConfirm={() => asked && handleRemove(asked)}
      >
        Tego nie da się cofnąć. Znikną także notatki i zdjęcia tego przepisu.
      </ConfirmDialog>
    </>
  );
}

function Row({
  recipe,
  isRestoring,
  error,
  onRestore,
  onRemove,
}: {
  recipe: TrashedRecipe;
  isRestoring: boolean;
  error: Error | undefined;
  onRestore: () => void;
  onRemove: () => void;
}) {
  const { name, photo, deletedAt, deleteAfter } = recipe;
  return (
    <>
      {/* With larger text, the name goes below the photograph. */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="aspect-4/3 w-28 shrink-0 overflow-hidden rounded-tile">
          <RecipeImage title={name} sizes="10rem" {...(photo && photoSources(photo))} />
        </div>
        <div className="flex min-w-0 grow basis-40 flex-col gap-1">
          <h2 className="text-card font-medium text-wrap hyphens-auto">{name}</h2>
          <p className="text-small text-ink-secondary">
            Usunięto: <time dateTime={deletedAt}>{dayText(deletedAt)}</time>
          </p>
          <p className="text-small">{timeLeftText(deleteAfter)}</p>
        </div>
      </div>
      <div role="alert" className="empty:hidden">
        {error && <FieldError>{errorMessage(error)}</FieldError>}
      </div>
      <div className="flex flex-wrap gap-3 *:grow *:basis-52">
        <Button
          variant="secondary"
          icon="restore"
          pending={isRestoring}
          aria-label={`Przywróć: ${name}`}
          onClick={onRestore}
        >
          {isRestoring ? "Przywracam…" : "Przywróć"}
        </Button>
        <Button
          variant="destructive-soft"
          icon="delete"
          aria-label={`Usuń na zawsze: ${name}`}
          onClick={onRemove}
        >
          Usuń na zawsze
        </Button>
      </div>
    </>
  );
}
