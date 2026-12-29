"use client";

import {
  capitalizeName,
  type Photo,
  type RecipeDetails,
  type Recognition,
  type RecognitionDraft,
  type SimilarRecipe,
  type Uncertainty,
} from "@przepisy/shared";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import {
  type DraftName,
  type RecipeDraft,
  removeDraft,
  useIsUnstored,
  waitingDraftName,
  writeDraft,
} from "@/lib/recipe-drafts";
import {
  type Direction,
  dishImageRecipe,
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
  placePhoto,
  type RecipeForm as FormValues,
  removeGroup,
  restoreIngredient,
  toRecipeInput,
  updatePhotos,
  withRequiredFields,
} from "@/lib/recipe-form";
import { useCategories } from "@/lib/labels";
import {
  type Doubt,
  isOpen,
  readDoubts,
  reviewMark,
  settledIds,
} from "@/lib/import-review";
import { importPath, useSaveReview } from "@/lib/recognitions";
import { holdWaiting } from "@/lib/offline/waiting-recipes";
import { useSaveRecipe } from "@/lib/recipes";
import { returnToPage } from "@/lib/return-to-page";
import { uploadProblem, usePhotoUploads } from "@/lib/use-photo-uploads";
import { LOST_PHOTOS, useStoredPhotos } from "@/lib/use-stored-photos";
import { useUndo } from "@/lib/use-undo";
import { DishPhoto } from "../../photos/dish-photo";
import { OriginalPhotos } from "../../photos/original-photos";
import { RecipeOriginals } from "../../photos/recipe-originals";
import { Button, ButtonLink } from "../../ui/button";
import { ExpandableSection } from "../../ui/expandable-section";
import { FieldError, TextArea, TextInput } from "../../ui/field";
import { SectionHeading } from "../../ui/headings";
import { ConfirmDialog } from "../../ui/modal";
import { ActionBar } from "../../ui/page";
import { useToast } from "../../ui/toast";
import { DOUBT_AREA, DoubtNote } from "../import/doubt-note";
import { ReviewActions } from "../import/review-actions";
import { ReviewIntro } from "../import/review-intro";
import { SourcePanel, SourceViewer } from "../import/source-view";
import { CategoryField, TagField } from "./label-fields";
import { LineList } from "./line-list";
import {
  ChangedRecipeDialog,
  DeletedRecipeDialog,
  SimilarRecipesDialog,
} from "./save-dialogs";

/** A form in which nothing is written yet. */
const NOTHING = fingerprint(emptyForm());

/** The review of a recipe that the AI has read. */
export type ReviewTask = {
  recognition: Recognition;
  draft: RecognitionDraft;
  /** What the form holds when nothing was changed on this device. */
  start: RecipeDraft;
};

type RecipeFormProps = {
  draftName: DraftName;
  /** What the form starts with: an empty recipe, a saved one, or an unfinished one. */
  initial: RecipeDraft;
  /** Missing for a recipe that the user writes. */
  review?: ReviewTask;
};

/** The form of a new, a saved or a recognized recipe. Everything typed is kept on the device at once. */
export function RecipeForm({ draftName, initial, review }: RecipeFormProps) {
  const router = useRouter();
  const showToast = useToast();
  const categories = useCategories().data;

  const [form, setForm] = useState(initial.form);
  const [base, setBase] = useState(initial.base);
  const [confirmed, setConfirmed] = useState(initial.confirmed ?? []);
  const [showErrors, setShowErrors] = useState(false);
  const [isOrdering, setIsOrdering] = useState({ ingredients: false, steps: false });
  const [announcement, setAnnouncement] = useState("");
  const [similar, setSimilar] = useState<SimilarRecipe[] | null>(null);
  const [newest, setNewest] = useState<RecipeDetails | null>(null);
  const [isDeleted, setIsDeleted] = useState(false);
  /** It waits on this device now, and the page is about to change. */
  const [isKept, setIsKept] = useState(false);
  /** The user wanted to save while photographs were still on their way. */
  const [showUploadProblem, setShowUploadProblem] = useState(false);
  /** The user wanted to save while something uncertain was not settled. */
  const [showOpenDoubts, setShowOpenDoubts] = useState(false);
  const [isSourceOpen, setIsSourceOpen] = useState(false);
  const [sourcePage, setSourcePage] = useState(0);
  const [isAskingToCancel, setIsAskingToCancel] = useState(false);

  const content = useRef<HTMLDivElement>(null);
  /** A selector of what gets the focus once the next change is on the screen. */
  const focusNext = useRef<string>(null);
  /** Set at once, unlike `isPending`, so that a second tap finds it. */
  const isSending = useRef(false);
  const isSaved = useRef(false);
  const isUnstored = useIsUnstored(draftName);
  const undo = useUndo();

  function finish(message: string) {
    isSaved.current = true;
    undo.forget();
    removeDraft(draftName);
    showToast({ message });
  }
  const saveRecipe = useSaveRecipe(
    () => finish("Przepis został zapisany."),
    // The recipe waits on this device, and is sent once there is a connection.
    ({ id, base, allowSimilar }) => {
      const waiting = { problem: null, allowSimilar };
      const name = waitingDraftName({ base, recipeId: id });
      // When there is no room for it, the form stays open and reports the failure.
      if (!writeDraft(name, { form, base, recipeId: id, waiting })) return;
      isSaved.current = true;
      undo.forget();
      if (name !== draftName) removeDraft(draftName);
      showToast({ message: "Zapisano na tym urządzeniu." });
    },
  );
  const saveReview = useSaveReview((recipe) => {
    finish(recipe ? "Przepis został zapisany." : "Przepis jest sprawdzony.");
    const list = review && isOneOfSeveral ? importPath(review.recognition.id) : "/";
    returnToPage(router, recipe && !isOneOfSeveral ? `/przepisy/${recipe.id}` : list);
  });
  const save = review ? saveReview : saveRecipe;

  const errors = showErrors ? findErrors(form) : null;

  // --- Keeping the draft ----------------------------------------------------

  /** Another one when a deleted recipe is saved as a new one. */
  const [recipeId, setRecipeId] = useState(initial.recipeId);
  /** What was saved without a connection stays that way until something is changed. */
  const [waitingMark] = useState(() => initial.waiting && fingerprint(initial.form));
  useEffect(() => holdWaiting(draftName), [draftName]);
  const [startMark] = useState(() => review && reviewMark(review.start));
  useEffect(() => {
    if (isSaved.current) return;
    if (waitingMark && fingerprint(form) === waitingMark) {
      writeDraft(draftName, initial);
      return;
    }
    const draft = { form, base, recipeId, ...(startMark && { confirmed }) };
    const isUnchanged = startMark
      ? reviewMark(draft) === startMark
      : fingerprint(form) === (base?.fingerprint ?? NOTHING);
    if (isUnchanged) removeDraft(draftName);
    else writeDraft(draftName, draft);
  }, [form, base, recipeId, draftName, confirmed, startMark, waitingMark, initial]);

  useEffect(() => {
    // Only when the browser could not store the draft. Otherwise nothing gets lost.
    if (!isUnstored) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isUnstored]);

  // --- Photographs ----------------------------------------------------------

  const uploads = usePhotoUploads("ORIGINAL", (id, photo) =>
    setForm((form) => ({
      ...form,
      originalPhotos: placePhoto(form.originalPhotos, id, photo),
    })),
  );
  const lostPhotos = useStoredPhotos(initial.form, setForm);
  const photosProblem = showUploadProblem ? uploadProblem(uploads) : null;

  // --- Focus ----------------------------------------------------------------

  useEffect(() => {
    if (!focusNext.current) return;
    content.current?.querySelector<HTMLElement>(focusNext.current)?.focus();
    focusNext.current = null;
  });

  const fieldOf = (id: string) => `[data-line="${id}"] textarea`;

  // --- Uncertain places of a recipe that the AI has read ----------------------

  const isOneOfSeveral = review !== undefined && review.recognition.drafts.length > 1;
  const doubts = review ? readDoubts(review.draft.content, { form, confirmed }) : [];
  const openDoubts = doubts.filter(isOpen);
  const originals = form.originalPhotos.flatMap(({ photo }) => photo ?? []);
  const source = { photos: originals, text: review?.recognition.text ?? null };
  const sourceProps = {
    source,
    page: Math.min(sourcePage, Math.max(originals.length - 1, 0)),
    onPage: setSourcePage,
  };

  function showSource({ photoId }: Uncertainty) {
    const page = originals.findIndex((photo) => photo.id === photoId);
    if (page >= 0) setSourcePage(page);
    setIsSourceOpen(true);
  }

  function confirmDoubt({ id }: Uncertainty) {
    focusNext.current = `[data-doubt="${id}"]`;
    setConfirmed((confirmed) => [...confirmed, id]);
  }

  function showDoubts(of: (doubt: Doubt) => boolean) {
    const here = doubts.filter((doubt) => of(doubt) && doubt.state !== "removed");
    if (here.length === 0) return null;
    return {
      hasOpen: here.some(isOpen),
      notes: (
        <div className="flex flex-col gap-4">
          {here.map((doubt) => (
            <DoubtNote
              key={doubt.id}
              doubt={doubt}
              source={source.text === null ? "photos" : "text"}
              onShowSource={() => showSource(doubt)}
              onConfirm={() => confirmDoubt(doubt)}
            />
          ))}
        </div>
      ),
    };
  }
  /** Leaves the review. What was read and corrected stays until the user deletes it. */
  function cancelReview() {
    if (isBusy) return;
    if (review && isOneOfSeveral) {
      return returnToPage(router, importPath(review.recognition.id));
    }
    showToast({ message: "Przepis czeka na stronie „Dodaj przepis”." });
    returnToPage(router, "/dodaj");
  }

  const isEdit = initial.base !== null;
  const canCancel = isEdit || review !== undefined;

  /** Leaves the form of a saved recipe. Only a second press gives changes up. */
  function cancelEdit() {
    if (isBusy) return;
    if (fingerprint(form) === (waitingMark ?? base?.fingerprint)) return leaveEdit();
    setIsAskingToCancel(true);
  }

  function leaveEdit() {
    isSaved.current = true;
    undo.forget();
    // What was saved without a connection still waits to be sent.
    if (initial.waiting) writeDraft(draftName, initial);
    else removeDraft(draftName);
    returnToPage(router, `/przepisy/${recipeId}`);
  }

  const doubtsOfLine = (id: string) => showDoubts(({ lineId }) => lineId === id);
  const doubtsOfPart = (part: Uncertainty["part"]) =>
    showDoubts((doubt) => doubt.part === part);
  const nameDoubts = doubtsOfPart("name");
  const tipDoubts = doubtsOfPart("tip");
  const recipeDoubts = doubtsOfPart("recipe");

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

  function send({
    publish = true,
    ...options
  }: {
    /** Instead of the present ones, which change only with the next drawing. */
    as?: Pick<RecipeDraft, "base" | "recipeId">;
    allowSimilar?: boolean;
    publish?: boolean;
  } = {}) {
    if (isSending.current) return;
    isSending.current = true;
    setSimilar(null);
    setNewest(null);
    setIsDeleted(false);
    const recipe = toRecipeInput(form);
    if (review) {
      return saveReview.mutate(
        {
          recognitionId: review.recognition.id,
          draftId: review.draft.id,
          recipe,
          settled: settledIds(doubts),
          publish,
          allowSimilar: options.allowSimilar ?? false,
        },
        {
          onSuccess: (result) => {
            if (result.status === "similar") setSimilar(result.similar[0]?.recipes ?? []);
          },
          onSettled: (result) => {
            isSending.current =
              result?.status === "saved" || result?.status === "reviewed";
          },
        },
      );
    }
    const as = options.as ?? { base, recipeId };
    saveRecipe.mutate(
      {
        id: as.recipeId,
        base: as.base,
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
          if (result.status === "deleted") setIsDeleted(true);
          if (result.status === "saved") {
            returnToPage(router, `/przepisy/${result.recipe.id}`);
          }
        },
        onError: () => {
          if (!isSaved.current) return;
          setIsKept(true);
          returnToPage(router, `/przepisy/${as.recipeId}`);
        },
        onSettled: (result) => {
          // Once saved, the button stays closed until the page has changed.
          isSending.current = result?.status === "saved" || isSaved.current;
        },
      },
    );
  }

  function handleSave({ publish = true } = {}) {
    const checked = withRequiredFields(form);
    if (!findErrors(checked)) {
      setShowErrors(false);
      setShowUploadProblem(uploadProblem(uploads) !== null);
      if (uploadProblem(uploads)) return;
      if (openDoubts.length === 0) return send({ publish });
      // A new object, so that the focus moves also at the second press.
      setForm({ ...form });
      setShowOpenDoubts(true);
      focusNext.current = "[data-open-doubt] button";
      return;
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
    send({ as: { base: next, recipeId } });
  }

  function saveAsNew() {
    const next = { base: null, recipeId: crypto.randomUUID() };
    setBase(next.base);
    setRecipeId(next.recipeId);
    send({ as: next });
  }

  const showRotated = (photo: Photo) => setForm((form) => updatePhotos(form, [photo]));

  const isBusy =
    isKept ||
    save.isPending ||
    save.data?.status === "saved" ||
    save.data?.status === "reviewed";
  const taken = saveReview.data?.status === "taken" ? saveReview.data : null;
  const allIngredients = form.groups.flatMap((group) => group.ingredients);

  const formElement = (
    <form
      noValidate
      onSubmit={(event) => event.preventDefault()}
      className={review ? "min-w-0" : "mt-6"}
    >
      {/* While saving, nothing can be typed that would not be saved. */}
      <div ref={content} inert={isBusy} className="flex flex-col gap-10 pb-10">
        <div role="alert" className="empty:hidden">
          {lostPhotos && <FieldError>{LOST_PHOTOS}</FieldError>}
        </div>
        {review && (
          <ReviewIntro
            recognition={review.recognition}
            draft={review.draft}
            form={form}
            openCount={openDoubts.length}
          />
        )}
        {recipeDoubts && (
          <div className={recipeDoubts.hasOpen ? DOUBT_AREA : undefined}>
            {recipeDoubts.notes}
          </div>
        )}
        <div className={`flex flex-col gap-3 ${nameDoubts?.hasOpen ? DOUBT_AREA : ""}`}>
          <TextInput
            label="Nazwa przepisu"
            autoComplete="off"
            value={form.name}
            error={errors?.name}
            onChange={(event) => change({ name: event.target.value })}
            onBlur={() => {
              const name = capitalizeName(form.name);
              if (name !== form.name) change({ name });
            }}
          />
          {nameDoubts?.notes}
        </div>

        <DishPhoto
          title={form.name}
          recipeId={recipeId}
          imageRecipe={dishImageRecipe(form)}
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
          <p className="text-small text-ink-secondary">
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
                className={`flex flex-col gap-3 ${group.name === null ? "" : "rounded-tile surface-card p-4"}`}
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
                    <GroupDoubts doubts={doubtsOfLine(group.id)} />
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
                  doubts={doubtsOfLine}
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
          <p className="text-small text-ink-secondary">
            Opisz kolejne kroki. Numery dodają się same. Możesz też wkleić kilka kroków
            naraz, każdy w osobnym wierszu. Jeśli przepis nie ma opisu, zostaw to miejsce
            puste.
          </p>
          <LineList
            kind="step"
            doubts={doubtsOfLine}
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
          {tipDoubts && (
            <div className={tipDoubts.hasOpen ? DOUBT_AREA : undefined}>
              {tipDoubts.notes}
            </div>
          )}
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
          {review ? (
            originals.length > 0 && (
              <ExpandableSection title="Oryginalny przepis" headingLevel={2} defaultOpen>
                <div className="flex flex-col gap-4">
                  <RecipeOriginals photos={originals} />
                </div>
              </ExpandableSection>
            )
          ) : (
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
                isSaved={isEdit}
              />
            </ExpandableSection>
          )}
        </div>
        {review && source.text !== null && (
          // Beside the form, where there is room for it.
          <div className="@min-[52rem]:hidden">
            <ExpandableSection title="Wklejony tekst" headingLevel={2}>
              <p className="whitespace-pre-wrap">{source.text}</p>
            </ExpandableSection>
          </div>
        )}
        {isOneOfSeveral && (
          <Button
            variant="secondary"
            icon="check"
            pending={isBusy}
            onClick={() => handleSave({ publish: false })}
          >
            Sprawdzone, zapiszę później
          </Button>
        )}
        {review && (
          <ReviewActions
            recognition={review.recognition}
            draft={review.draft}
            form={form}
            open={openDoubts}
            onReplaced={() => {
              isSaved.current = true;
              removeDraft(draftName);
            }}
          />
        )}
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>
      <ActionBar replacesNavigation={canCancel}>
        <div role="alert">
          {save.isError && <FieldError>{errorMessage(save.error)}</FieldError>}
          {isUnstored && (
            <FieldError>
              To urządzenie nie może zachować niedokończonego przepisu. Zapisz go, zanim
              wyjdziesz z tej strony.
            </FieldError>
          )}
          {errors && <FieldError>Sprawdź zaznaczone pola.</FieldError>}
          {photosProblem && <FieldError>{photosProblem}</FieldError>}
          {showOpenDoubts && openDoubts.length > 0 && !errors && (
            <FieldError>
              Popraw zaznaczone miejsca albo potwierdź, że są dobre. Zostało:{" "}
              {openDoubts.length}.
            </FieldError>
          )}
          {taken && (
            <FieldError>
              Ten przepis jest już zapisany w książce, z innym tekstem. Otwórz go i popraw
              tam.
            </FieldError>
          )}
        </div>
        {taken?.recipeId && (
          <ButtonLink
            variant="secondary"
            icon="recipe"
            href={`/przepisy/${taken.recipeId}`}
          >
            Zobacz zapisany przepis
          </ButtonLink>
        )}
        <div className="flex flex-wrap gap-3 *:grow *:basis-40">
          <Button pending={isBusy} onClick={() => handleSave()}>
            {isBusy ? "Zapisuję…" : isEdit ? "Zapisz" : "Zapisz przepis"}
          </Button>
          {canCancel && (
            <Button variant="secondary" onClick={review ? cancelReview : cancelEdit}>
              Anuluj
            </Button>
          )}
        </div>
      </ActionBar>

      <ConfirmDialog
        open={isAskingToCancel}
        onClose={() => setIsAskingToCancel(false)}
        title="Odrzucić zmiany?"
        confirmLabel="Odrzuć zmiany"
        cancelLabel="Wróć do przepisu"
        destructive
        onConfirm={leaveEdit}
      >
        Przepis w książce zostanie taki, jaki był. Tych zmian nie da się odzyskać.
      </ConfirmDialog>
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
      <DeletedRecipeDialog
        open={isDeleted}
        onSaveAsNew={saveAsNew}
        onClose={() => setIsDeleted(false)}
      />
    </form>
  );
  if (!review) return formElement;
  return (
    <div className="mx-auto mt-6 grid max-w-3xl items-start gap-8 @min-[52rem]:max-w-none @min-[52rem]:grid-cols-2">
      <SourcePanel {...sourceProps} />
      {formElement}
      <SourceViewer
        {...sourceProps}
        isOpen={isSourceOpen}
        onClose={() => setIsSourceOpen(false)}
      />
    </div>
  );
}

/** Below the name of a group, which has other fields beside it in the same frame. */
function GroupDoubts({
  doubts,
}: {
  doubts: { notes: ReactNode; hasOpen: boolean } | null;
}) {
  if (!doubts) return null;
  return <div className={doubts.hasOpen ? DOUBT_AREA : undefined}>{doubts.notes}</div>;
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
