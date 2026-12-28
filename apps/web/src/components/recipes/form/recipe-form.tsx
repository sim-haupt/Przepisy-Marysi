"use client";

import type { Photo, RecipeDetails, SimilarRecipe } from "@przepisy/shared";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import {
  type DraftName,
  type RecipeDraft,
  removeDraft,
  writeDraft,
} from "@/lib/recipe-drafts";
import {
  type Direction,
  editLine,
  emptyForm,
  findErrors,
  fingerprint,
  formFromRecipe,
  type IngredientGroup,
  moveIngredient,
  moveLine,
  newGroup,
  newLine,
  photoIds,
  placePhoto,
  type RecipeForm as FormValues,
  removeGroup,
  restoreIngredient,
  toRecipeInput,
  updatePhotos,
  withoutPhotos,
  withRequiredFields,
} from "@/lib/recipe-form";
import { useCategories } from "@/lib/labels";
import { renewPhotos } from "@/lib/photos";
import { useSaveRecipe } from "@/lib/recipes";
import { returnToPage } from "@/lib/return-to-page";
import { uploadProblem, usePhotoUploads } from "@/lib/use-photo-uploads";
import { useUndo } from "@/lib/use-undo";
import { DishPhoto } from "../../photos/dish-photo";
import { OriginalPhotos } from "../../photos/original-photos";
import { Button } from "../../ui/button";
import { ExpandableSection } from "../../ui/expandable-section";
import { FieldError, TextArea, TextInput } from "../../ui/field";
import { SectionHeading } from "../../ui/headings";
import { ActionBar } from "../../ui/page";
import { useToast } from "../../ui/toast";
import { CategoryField, TagField } from "./label-fields";
import { LineList } from "./line-list";
import { ChangedRecipeDialog, SimilarRecipesDialog } from "./save-dialogs";

/** A form in which nothing is written yet. */
const NOTHING = fingerprint(emptyForm());

type RecipeFormProps = {
  draftName: DraftName;
  /** What the form starts with: an empty recipe, a saved one, or an unfinished one. */
  initial: RecipeDraft;
};

/** The form of a new or a saved recipe. Everything typed is kept on the device at once. */
export function RecipeForm({ draftName, initial }: RecipeFormProps) {
  const router = useRouter();
  const showToast = useToast();
  const categories = useCategories().data;

  const [form, setForm] = useState(initial.form);
  const [base, setBase] = useState(initial.base);
  const [showErrors, setShowErrors] = useState(false);
  const [isOrdering, setIsOrdering] = useState({ ingredients: false, steps: false });
  const [announcement, setAnnouncement] = useState("");
  const [similar, setSimilar] = useState<SimilarRecipe[] | null>(null);
  const [newest, setNewest] = useState<RecipeDetails | null>(null);
  /** The user wanted to save while photographs were still on their way. */
  const [showUploadProblem, setShowUploadProblem] = useState(false);
  const [lostPhotos, setLostPhotos] = useState(false);

  const content = useRef<HTMLDivElement>(null);
  /** A selector of what gets the focus once the next change is on the screen. */
  const focusNext = useRef<string>(null);
  /** Set at once, unlike `isPending`, so that a second tap finds it. */
  const isSending = useRef(false);
  const isSaved = useRef(false);
  const isStored = useRef(true);
  const undo = useUndo();

  const save = useSaveRecipe(() => {
    isSaved.current = true;
    undo.forget();
    removeDraft(draftName);
    showToast({ message: "Przepis został zapisany." });
  });

  const errors = showErrors ? findErrors(form) : null;

  // --- Keeping the draft ----------------------------------------------------

  const { recipeId } = initial;
  useEffect(() => {
    if (isSaved.current) return;
    if (fingerprint(form) === (base?.fingerprint ?? NOTHING)) {
      removeDraft(draftName);
      isStored.current = true;
    } else {
      isStored.current = writeDraft(draftName, { form, base, recipeId });
    }
  }, [form, base, recipeId, draftName]);

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      // Only when the browser could not store the draft. Otherwise nothing gets lost.
      if (!isStored.current) event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  // --- Photographs ----------------------------------------------------------

  const uploads = usePhotoUploads("ORIGINAL", (id, photo) =>
    setForm((form) => ({
      ...form,
      originalPhotos: placePhoto(form.originalPhotos, id, photo),
    })),
  );
  const photosProblem = showUploadProblem ? uploadProblem(uploads) : null;

  // Photographs that no recipe uses are deleted after a while. This starts the time again.
  const [firstPhotoIds] = useState(() => photoIds(initial.form));
  useEffect(() => {
    if (firstPhotoIds.length === 0) return;
    const stop = new AbortController();
    renewPhotos(firstPhotoIds, stop.signal).then(
      (stored) => {
        const found = new Set(stored.map((photo) => photo.id));
        const missing = new Set(firstPhotoIds.filter((id) => !found.has(id)));
        setForm((form) => withoutPhotos(updatePhotos(form, stored), missing));
        setLostPhotos(missing.size > 0);
      },
      // Without a connection the form works as before, and saving reports what is wrong.
      () => undefined,
    );
    return () => stop.abort();
  }, [firstPhotoIds]);

  // --- Focus ----------------------------------------------------------------

  useEffect(() => {
    if (!focusNext.current) return;
    content.current?.querySelector<HTMLElement>(focusNext.current)?.focus();
    focusNext.current = null;
  });

  const fieldOf = (id: string) => `[data-line="${id}"] textarea`;

  // --- Changes --------------------------------------------------------------

  const change = (part: Partial<FormValues>) => setForm((form) => ({ ...form, ...part }));

  function announceAdded(added: number) {
    if (added > 1) setAnnouncement(`Dodano wiersze: ${added + 1}.`);
  }

  function editIngredient(group: IngredientGroup, id: string, text: string) {
    const { lines, added, focusId } = editLine(group.ingredients, id, text, "ingredient");
    change({ groups: replaceGroup(form.groups, { ...group, ingredients: lines }) });
    if (focusId) focusNext.current = fieldOf(focusId);
    announceAdded(added);
  }

  function editStep(id: string, text: string) {
    const { lines, added, focusId } = editLine(form.steps, id, text, "step");
    change({ steps: lines });
    if (focusId) focusNext.current = fieldOf(focusId);
    announceAdded(added);
  }

  function addIngredient(group: IngredientGroup) {
    // An empty line at the end is waiting already.
    const last = group.ingredients.at(-1);
    const line = last && !last.text.trim() ? last : newLine();
    const ingredients = line === last ? group.ingredients : [...group.ingredients, line];
    focusNext.current = fieldOf(line.id);
    change({ groups: replaceGroup(form.groups, { ...group, ingredients }) });
  }

  function addStep() {
    const last = form.steps.at(-1);
    const line = last && !last.text.trim() ? last : newLine();
    focusNext.current = fieldOf(line.id);
    change({ steps: line === last ? form.steps : [...form.steps, line] });
  }

  function addGroup() {
    const group = newGroup("");
    focusNext.current = `[data-group="${group.id}"] input`;
    change({ groups: [...form.groups, group] });
  }

  /** The neighbour's button and not its field, which would open the keyboard of a phone. */
  function focusAfterRemoval(ids: string[], index: number, section: string) {
    const neighbour = ids[index + 1] ?? ids[index - 1];
    focusNext.current = neighbour
      ? `[data-line="${neighbour}"] button`
      : `[data-add="${section}"] button`;
  }

  const offerUndo = (message: string, restore: (form: FormValues) => FormValues) =>
    undo.offer(message, () => setForm(restore));

  function removeIngredient(group: IngredientGroup, id: string) {
    const index = group.ingredients.findIndex((line) => line.id === id);
    const line = group.ingredients[index]!;
    const ingredients = group.ingredients.toSpliced(index, 1);
    const ids = group.ingredients.map((line) => line.id);
    focusAfterRemoval(ids, index, group.id);
    change({ groups: replaceGroup(form.groups, { ...group, ingredients }) });
    if (!line.text.trim()) return;
    offerUndo("Składnik usunięty.", (form) => ({
      ...form,
      groups: restoreIngredient(form.groups, line, { groupId: group.id, index }),
    }));
  }

  function removeStep(id: string) {
    const index = form.steps.findIndex((line) => line.id === id);
    const line = form.steps[index]!;
    focusAfterRemoval(
      form.steps.map((line) => line.id),
      index,
      "steps",
    );
    change({ steps: form.steps.toSpliced(index, 1) });
    if (!line.text.trim()) return;
    offerUndo("Krok usunięty.", (form) => ({
      ...form,
      steps: form.steps.toSpliced(index, 0, line),
    }));
  }

  function announceMove(id: string, direction: Direction, ids: string[], label: string) {
    focusNext.current = `[data-line="${id}"] [data-move="${direction}"]`;
    setAnnouncement(`${label} ${ids.indexOf(id) + 1} z ${ids.length}`);
  }

  // --- Saving ---------------------------------------------------------------

  function send(options: { base?: RecipeDraft["base"]; allowSimilar?: boolean } = {}) {
    if (isSending.current) return;
    isSending.current = true;
    setSimilar(null);
    setNewest(null);
    const recipe = toRecipeInput(form);
    save.mutate(
      {
        id: recipeId,
        base: options.base ?? base,
        allowSimilar: options.allowSimilar ?? false,
        recipe: {
          ...recipe,
          // Someone may have deleted a category since the draft was written.
          categoryIds: recipe.categoryIds.filter(
            (id) => categories?.some((category) => category.id === id) ?? true,
          ),
        },
      },
      {
        onSuccess: (result) => {
          if (result.status === "similar") setSimilar(result.similar);
          if (result.status === "changed") setNewest(result.newest);
          if (result.status === "saved") {
            returnToPage(router, `/przepisy/${result.recipe.id}`);
          }
        },
        onSettled: (result) => {
          // Once saved, the button stays closed until the page has changed.
          isSending.current = result?.status === "saved";
        },
      },
    );
  }

  function handleSave() {
    const checked = withRequiredFields(form);
    if (!findErrors(checked)) {
      setShowUploadProblem(uploadProblem(uploads) !== null);
      return uploadProblem(uploads) ? undefined : send();
    }
    setForm(checked);
    setShowErrors(true);
    focusNext.current = "[aria-invalid=true]";
  }

  function overwrite() {
    if (!newest) return;
    const next = {
      version: newest.version,
      fingerprint: fingerprint(formFromRecipe(newest)),
    };
    setBase(next);
    send({ base: next });
  }

  const showRotated = (photo: Photo) => setForm((form) => updatePhotos(form, [photo]));

  const isBusy = save.isPending || save.data?.status === "saved";
  const allIngredients = form.groups.flatMap((group) => group.ingredients);

  return (
    <form noValidate onSubmit={(event) => event.preventDefault()} className="mt-6">
      {/* While saving, nothing can be typed that would not be saved. */}
      <div ref={content} inert={isBusy} className="flex flex-col gap-10 pb-10">
        <div role="alert" className="empty:hidden">
          {lostPhotos && (
            <FieldError>
              Niektórych zdjęć już nie ma, bo przepis długo czekał na zapisanie. Dodaj je
              jeszcze raz.
            </FieldError>
          )}
        </div>
        <TextInput
          label="Nazwa przepisu"
          autoComplete="off"
          value={form.name}
          error={errors?.name}
          onChange={(event) => change({ name: event.target.value })}
        />

        <DishPhoto
          title={form.name}
          photo={form.dishPhoto}
          onChange={(dishPhoto) => change({ dishPhoto })}
          offerUndo={undo.offer}
          onRotated={showRotated}
        />

        <section aria-labelledby="ingredients" className="flex flex-col gap-5">
          <SectionHeading
            id="ingredients"
            action={
              allIngredients.length > 1 && (
                <OrderButton
                  what="składników"
                  isOrdering={isOrdering.ingredients}
                  onToggle={(ingredients) =>
                    setIsOrdering({ ...isOrdering, ingredients })
                  }
                />
              )
            }
          >
            Składniki
          </SectionHeading>
          <p className="text-secondary text-text-secondary">
            Każdy składnik wpisz osobno, na przykład: 300 g mąki. Możesz też wkleić kilka
            naraz, każdy w osobnym wierszu.
          </p>
          {form.groups.map((group) => {
            const firstIndex = allIngredients.indexOf(group.ingredients[0]!);
            return (
              <div
                key={group.id}
                data-group={group.id}
                role="group"
                aria-label={group.name?.trim() || "Składniki"}
                className={`flex flex-col gap-3 ${group.name === null ? "" : "rounded-control border border-border p-4"}`}
              >
                {group.name !== null && (
                  <>
                    <TextInput
                      label="Nazwa grupy"
                      hint="Na przykład: Ciasto albo Krem"
                      autoComplete="off"
                      value={group.name}
                      error={errors?.lines[group.id]}
                      onChange={({ target }) =>
                        change({
                          groups: replaceGroup(form.groups, {
                            ...group,
                            name: target.value,
                          }),
                        })
                      }
                    />
                    <div className="-ml-3">
                      <Button
                        variant="text"
                        onClick={() => {
                          change({ groups: removeGroup(form.groups, group.id) });
                          setAnnouncement("Grupa usunięta. Jej składniki zostały.");
                          focusNext.current = '[data-add="group"] button';
                        }}
                      >
                        Usuń grupę, zostaw składniki
                      </Button>
                    </div>
                  </>
                )}
                <LineList
                  kind="ingredient"
                  lines={group.ingredients}
                  errors={errors?.lines}
                  start={firstIndex + 1}
                  isOrdering={isOrdering.ingredients && allIngredients.length > 1}
                  canMove={(id, direction) =>
                    moveIngredient(form.groups, id, direction) !== form.groups
                  }
                  onEdit={(id, text) => editIngredient(group, id, text)}
                  onRemove={(id) => removeIngredient(group, id)}
                  onMove={(id, direction) => {
                    const groups = moveIngredient(form.groups, id, direction);
                    change({ groups });
                    const ids = groups.flatMap((g) => g.ingredients.map((i) => i.id));
                    announceMove(id, direction, ids, "Składnik");
                  }}
                />
                <div data-add={group.id}>
                  <Button
                    variant="secondary"
                    icon="add"
                    onClick={() => addIngredient(group)}
                  >
                    Dodaj składnik
                  </Button>
                </div>
              </div>
            );
          })}
          <div data-add="group" className="-ml-3">
            <Button variant="text" icon="add" onClick={addGroup}>
              Dodaj grupę składników
            </Button>
          </div>
        </section>

        <section aria-labelledby="steps" className="flex flex-col gap-5">
          <SectionHeading
            id="steps"
            action={
              form.steps.length > 1 && (
                <OrderButton
                  what="kroków"
                  isOrdering={isOrdering.steps}
                  onToggle={(steps) => setIsOrdering({ ...isOrdering, steps })}
                />
              )
            }
          >
            Sposób przygotowania
          </SectionHeading>
          <p className="text-secondary text-text-secondary">
            Opisz kolejne kroki. Numery dodają się same. Możesz też wkleić kilka kroków
            naraz, każdy w osobnym wierszu.
          </p>
          <LineList
            kind="step"
            lines={form.steps}
            errors={errors?.lines}
            isOrdering={isOrdering.steps && form.steps.length > 1}
            canMove={(id, direction) =>
              moveLine(form.steps, id, direction) !== form.steps
            }
            onEdit={editStep}
            onRemove={removeStep}
            onMove={(id, direction) => {
              const steps = moveLine(form.steps, id, direction);
              change({ steps });
              announceMove(
                id,
                direction,
                steps.map((step) => step.id),
                "Krok",
              );
            }}
          />
          <div data-add="steps">
            <Button variant="secondary" icon="add" onClick={addStep}>
              Dodaj krok
            </Button>
          </div>
        </section>

        <div className="flex flex-col gap-3">
          <ExpandableSection
            title="Wskazówki"
            optional
            headingLevel={2}
            defaultOpen={initial.form.tips !== ""}
          >
            <TextArea
              label="Wskazówki"
              labelHidden
              hint="Na przykład: z czym podać albo czym zastąpić składnik."
              value={form.tips}
              error={errors?.tips}
              onChange={(event) => change({ tips: event.target.value })}
            />
          </ExpandableSection>
          <ExpandableSection
            title="Moje notatki"
            optional
            headingLevel={2}
            defaultOpen={initial.form.personalNotes !== ""}
          >
            <TextArea
              label="Moje notatki"
              labelHidden
              hint="Na przykład: od kogo jest przepis albo na jaką okazję."
              value={form.personalNotes}
              error={errors?.personalNotes}
              onChange={(event) => change({ personalNotes: event.target.value })}
            />
          </ExpandableSection>
          <ExpandableSection
            title="Kategorie"
            optional
            headingLevel={2}
            defaultOpen={initial.form.categoryIds.length > 0}
          >
            <CategoryField form={form} onChange={setForm} />
          </ExpandableSection>
          <ExpandableSection
            title="Tagi"
            optional
            headingLevel={2}
            defaultOpen={initial.form.tags.length > 0 || initial.form.newTag !== ""}
          >
            <TagField form={form} onChange={setForm} />
          </ExpandableSection>
          <ExpandableSection
            title="Oryginalny przepis"
            optional
            headingLevel={2}
            defaultOpen={initial.form.originalPhotos.length > 0}
          >
            <OriginalPhotos
              photos={form.originalPhotos}
              onChange={(change) =>
                setForm((form) => ({
                  ...form,
                  originalPhotos: change(form.originalPhotos),
                }))
              }
              uploads={uploads}
              offerUndo={undo.offer}
              onRotated={showRotated}
            />
          </ExpandableSection>
        </div>
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>
      <ActionBar>
        <div role="alert">
          {save.isError && <FieldError>{errorMessage(save.error)}</FieldError>}
          {errors && <FieldError>Sprawdź zaznaczone pola.</FieldError>}
          {photosProblem && <FieldError>{photosProblem}</FieldError>}
        </div>
        <Button fullWidth pending={isBusy} onClick={handleSave}>
          {isBusy ? "Zapisuję…" : "Zapisz przepis"}
        </Button>
      </ActionBar>

      <SimilarRecipesDialog
        similar={similar}
        onSaveAnyway={() => send({ allowSimilar: true })}
        onClose={() => setSimilar(null)}
      />
      <ChangedRecipeDialog
        open={newest !== null}
        recipeId={recipeId}
        onOverwrite={overwrite}
        onClose={() => setNewest(null)}
      />
    </form>
  );
}

const replaceGroup = (groups: IngredientGroup[], changed: IngredientGroup) =>
  groups.map((group) => (group.id === changed.id ? changed : group));

function OrderButton({
  what,
  isOrdering,
  onToggle,
}: {
  what: string;
  isOrdering: boolean;
  onToggle: (isOrdering: boolean) => void;
}) {
  const label = isOrdering ? "Gotowe" : "Zmień kolejność";
  return (
    <Button
      variant="text"
      icon={isOrdering ? "check" : "order"}
      aria-label={isOrdering ? `${label}: kolejność ${what}` : `${label} ${what}`}
      onClick={() => onToggle(!isOrdering)}
    >
      {label}
    </Button>
  );
}
