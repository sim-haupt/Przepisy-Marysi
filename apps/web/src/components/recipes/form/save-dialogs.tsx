import type { SimilarRecipe } from "@przepisy/shared";
import { Button, ButtonLink } from "../../ui/button";
import { Dialog } from "../../ui/modal";

/** Lets the user compare the new recipe with similar ones before it is saved. */
export function SimilarRecipesDialog({
  similar,
  onSaveAnyway,
  onClose,
}: {
  /** Null while there is nothing to ask. */
  similar: SimilarRecipe[] | null;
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
            Wróć do pisania
          </Button>
        </>
      }
    >
      <p>Sprawdź, czy to nie ten sam przepis. Nowy nie jest jeszcze zapisany.</p>
      {similar?.map(({ id, name, ingredients }) => (
        <section
          key={id}
          className="flex flex-col items-start gap-3 rounded-tile surface-card p-4"
        >
          <h3 className="text-card font-medium">{name}</h3>
          <ul aria-label="Składniki" className="flex flex-col gap-1">
            {ingredients.map((ingredient, index) => (
              <li key={index}>{ingredient}</li>
            ))}
          </ul>
          <ButtonLink variant="text" icon="recipe" href={`/przepisy/${id}`}>
            Zobacz ten przepis
          </ButtonLink>
        </section>
      ))}
    </Dialog>
  );
}

/** Explains that saving would replace something newer, and leaves the choice to the user. */
export function ChangedRecipeDialog({
  open,
  recipeId,
  onOverwrite,
  onClose,
}: {
  open: boolean;
  recipeId: string;
  onOverwrite: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ten przepis zmienił się w międzyczasie"
      actions={
        <>
          <ButtonLink href={`/przepisy/${recipeId}`}>Zobacz nowszą wersję</ButtonLink>
          <Button variant="secondary" onClick={onOverwrite}>
            Zapisz moją wersję
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Wróć do pisania
          </Button>
        </>
      }
    >
      <p>
        Ktoś zapisał go na innym urządzeniu albo w innym oknie. Twoje zmiany nie są
        jeszcze zapisane, ale nie zginą.
      </p>
      <p>Jeśli zapiszesz swoją wersję, zastąpi ona tę nowszą.</p>
    </Dialog>
  );
}

/** Leaves it to the user whether a deleted recipe comes back, as a new one. */
export function DeletedRecipeDialog({
  open,
  onSaveAsNew,
  onClose,
}: {
  open: boolean;
  onSaveAsNew: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ten przepis został usunięty"
      actions={
        <>
          <Button onClick={onSaveAsNew}>Zapisz jako nowy przepis</Button>
          <Button variant="secondary" onClick={onClose}>
            Wróć do pisania
          </Button>
        </>
      }
    >
      <p>
        Ktoś usunął go z książki na innym urządzeniu albo w innym oknie. To, co tu jest
        wpisane, nie jest zapisane w książce, ale nie zginie.
      </p>
    </Dialog>
  );
}
