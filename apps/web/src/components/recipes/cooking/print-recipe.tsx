"use client";

import type { RecipeDetails } from "@przepisy/shared";
import { useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { photoSources } from "@/lib/photos";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/choice";
import { FieldError } from "../../ui/field";
import { BottomSheet } from "../../ui/modal";

type Choice = { photo: boolean; notes: boolean };

/** Longer than this, nobody waits for a photograph. */
const WAIT_FOR_PHOTO_MS = 10_000;

const isSupported = () => typeof window.print === "function";

/**
 * "Drukuj przepis", and the sheet of paper. The paper is there from the first printing on, also when
 * it is started from the menu of the browser. Only the printer sees it.
 */
export function PrintRecipe({ recipe }: { recipe: RecipeDetails }) {
  const hasChoice = recipe.dishPhoto !== null || recipe.personalNotes !== null;
  const [isOpen, setIsOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>({ photo: true, notes: false });
  /** Null until something is printed. The menu of the browser prints without a photograph. */
  const [printed, setPrinted] = useState<Choice | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [error, setError] = useState<string>();
  const image = useRef<HTMLImageElement>(null);

  // Browsers use the title of the page as the name of a PDF.
  useEffect(() => {
    let before: string | undefined;
    function start() {
      before ??= document.title;
      document.title = recipe.name;
      flushSync(() => setPrinted((chosen) => chosen ?? { photo: false, notes: false }));
    }
    function end() {
      if (before !== undefined) document.title = before;
      before = undefined;
    }
    window.addEventListener("beforeprint", start);
    window.addEventListener("afterprint", end);
    return () => {
      end();
      window.removeEventListener("beforeprint", start);
      window.removeEventListener("afterprint", end);
    };
  }, [recipe.name]);

  function close() {
    setIsOpen(false);
    setError(undefined);
  }

  async function print() {
    if (!isSupported()) {
      setIsOpen(true);
      setError(
        "Ta przeglądarka nie potrafi drukować. Spróbuj w przeglądarce Chrome albo Safari.",
      );
      return;
    }
    setError(undefined);
    // The image has to exist before it can be waited for.
    flushSync(() => {
      setPrinted(choice);
      setIsPreparing(true);
    });
    const isReady = await isLoaded(image.current);
    setIsPreparing(false);
    if (!isReady) {
      setError(
        "Nie udało się wczytać zdjęcia. Spróbuj ponownie albo wydrukuj przepis bez zdjęcia.",
      );
      return;
    }
    // An open window would still be there when the printing is over.
    flushSync(close);
    window.print();
  }

  return (
    <>
      <Button
        variant="secondary"
        icon="print"
        onClick={() => (hasChoice ? setIsOpen(true) : void print())}
      >
        Drukuj przepis
      </Button>
      <BottomSheet open={isOpen} onClose={close} title="Drukuj przepis">
        {hasChoice && (
          <div className="flex flex-col gap-1 rounded-tile surface-card p-1">
            {recipe.dishPhoto && (
              <Checkbox
                label="Zdjęcie potrawy"
                description="Bez zdjęcia zużyjesz mniej tuszu."
                checked={choice.photo}
                onChange={(event) =>
                  setChoice({ ...choice, photo: event.target.checked })
                }
              />
            )}
            {recipe.personalNotes && (
              <Checkbox
                label="Moje notatki"
                checked={choice.notes}
                onChange={(event) =>
                  setChoice({ ...choice, notes: event.target.checked })
                }
              />
            )}
          </div>
        )}
        <div role="alert" className="empty:hidden">
          {error && <FieldError>{error}</FieldError>}
        </div>
        <Button icon="print" fullWidth pending={isPreparing} onClick={() => void print()}>
          {isPreparing ? "Przygotowuję…" : "Drukuj"}
        </Button>
        <p className="text-small text-ink-secondary">
          W oknie drukowania możesz też zapisać przepis jako plik PDF.
        </p>
      </BottomSheet>
      {printed &&
        createPortal(
          <PrintedRecipe recipe={recipe} choice={printed} image={image} />,
          document.body,
        )}
    </>
  );
}

async function isLoaded(image: HTMLImageElement | null): Promise<boolean> {
  if (!image) return true;
  const tooLong = new Promise<false>((resolve) =>
    setTimeout(() => resolve(false), WAIT_FOR_PHOTO_MS),
  );
  const loaded = image.decode().then(
    () => true,
    () => false,
  );
  return Promise.race([loaded, tooLong]);
}

/** Its look is in src/app/print.css. */
function PrintedRecipe({
  recipe,
  choice,
  image,
}: {
  recipe: RecipeDetails;
  choice: Choice;
  image: React.Ref<HTMLImageElement>;
}) {
  const ingredientCount = recipe.ingredientGroups.flatMap(
    ({ ingredients }) => ingredients,
  ).length;

  return (
    <article data-print className="hidden print:block">
      <h1>{recipe.name}</h1>
      {choice.photo && recipe.dishPhoto && (
        // Private photographs come from the API with a cookie, as in RecipeImage.
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={image} src={photoSources(recipe.dishPhoto).src} alt="" />
      )}
      <h2>Składniki</h2>
      <div data-columns={ingredientCount > 8 || undefined}>
        {recipe.ingredientGroups.map(({ id, name, ingredients }) => (
          <section key={id}>
            {name && <h3>{name}</h3>}
            <ul>
              {ingredients.map(({ id, text }) => (
                <li key={id}>{text}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {recipe.steps.length > 0 && (
        <>
          <h2>Sposób przygotowania</h2>
          <ol>
            {recipe.steps.map(({ id, text }) => (
              <li key={id}>{text}</li>
            ))}
          </ol>
        </>
      )}
      {recipe.tips.length > 0 && (
        <>
          <h2>Wskazówki</h2>
          {recipe.tips.map((tip, index) => (
            <p key={index}>{tip}</p>
          ))}
        </>
      )}
      {choice.notes && recipe.personalNotes && (
        <>
          <h2>Moje notatki</h2>
          <p>{recipe.personalNotes}</p>
        </>
      )}
    </article>
  );
}
