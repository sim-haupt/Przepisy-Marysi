import type { SimilarDraft } from "@przepisy/shared";
import { Button, ButtonLink } from "../../ui/button";
import { Dialog } from "../../ui/modal";

/** Before checked recipes are saved: which of them the cookbook seems to have already. */
export function SimilarDraftsDialog({
  similar,
  onSaveAnyway,
  onClose,
}: {
  /** Null while there is nothing to ask. */
  similar: SimilarDraft[] | null;
  onSaveAnyway: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={similar !== null}
      onClose={onClose}
      title="Masz już podobny przepis"
      actions={
        <>
          <Button onClick={onSaveAnyway}>Zapisz mimo to</Button>
          <Button variant="secondary" onClick={onClose}>
            Wróć do listy
          </Button>
        </>
      }
    >
      <p>Sprawdź, czy to nie te same przepisy. Nic nie jest jeszcze zapisane.</p>
      {similar?.map(({ draftId, name, recipes, drafts }) => (
        <section
          key={draftId}
          className="flex flex-col gap-3 rounded-control border border-border p-4"
        >
          <h3 className="font-heading text-recipe font-semibold">{name}</h3>
          {recipes.length > 0 && (
            <div>
              <p>Podobne przepisy w książce:</p>
              <ul className="-mx-3">
                {recipes.map((recipe) => (
                  <li key={recipe.id}>
                    <ButtonLink
                      variant="text"
                      icon="recipe"
                      href={`/przepisy/${recipe.id}`}
                    >
                      {recipe.name}
                    </ButtonLink>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {drafts.length > 0 && (
            <p>Podobny do innego z tej listy: „{drafts.join("”, „")}”.</p>
          )}
        </section>
      ))}
    </Dialog>
  );
}
