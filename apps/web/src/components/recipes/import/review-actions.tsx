"use client";

import type { Recognition, RecognitionDraft, Uncertainty } from "@przepisy/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { splitRecipe, tipKey } from "@/lib/import-review";
import { isFilled, type RecipeForm, tipsOf } from "@/lib/recipe-form";
import { importPath, useExcludeDraft } from "@/lib/recognitions";
import { returnToPage } from "@/lib/return-to-page";
import { useReplaceRecipes } from "@/lib/use-replace-recipes";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/choice";
import { FieldError, TextInput } from "../../ui/field";
import { Dialog } from "../../ui/modal";

type ReviewActionsProps = {
  recognition: Recognition;
  draft: RecognitionDraft;
  form: RecipeForm;
  open: Uncertainty[];
  /** Two other recipes have taken the place of this one. */
  onReplaced: () => void;
};

/** What can be wrong with a found recipe as a whole. */
export function ReviewActions(props: ReviewActionsProps) {
  const { recognition, draft } = props;
  const router = useRouter();
  const [isSplitting, setIsSplitting] = useState(false);
  const exclude = useExcludeDraft(recognition.id);
  return (
    <section aria-label="Inne możliwości" className="-mx-3 flex flex-col items-start">
      <Button variant="text" icon="split" onClick={() => setIsSplitting(true)}>
        To są dwa przepisy? Podziel
      </Button>
      <Button
        variant="text"
        icon="close"
        pending={exclude.isPending}
        onClick={() =>
          exclude.mutate(
            { draftId: draft.id, isExcluded: true },
            {
              onSuccess: () => {
                if (recognition.drafts.length > 1) {
                  returnToPage(router, importPath(recognition.id));
                }
              },
            },
          )
        }
      >
        Nie dodawaj tego przepisu
      </Button>
      <div role="alert" className="px-3 empty:hidden">
        {exclude.isError && <FieldError>{errorMessage(exclude.error)}</FieldError>}
      </div>
      <SplitDialog
        {...props}
        isOpen={isSplitting}
        onClose={() => setIsSplitting(false)}
      />
    </section>
  );
}

function SplitDialog({
  recognition,
  draft,
  form,
  open,
  onReplaced,
  isOpen,
  onClose,
}: ReviewActionsProps & { isOpen: boolean; onClose: () => void }) {
  const router = useRouter();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const replace = useReplaceRecipes(recognition.id);

  const groups = form.groups
    .map((group) => ({ ...group, ingredients: group.ingredients.filter(isFilled) }))
    .filter((group) => group.ingredients.length > 0);
  const steps = form.steps.filter(isFilled);
  const tips = tipsOf(form).map((text, index) => ({ id: tipKey(index), text }));
  const all = [...groups.flatMap((group) => group.ingredients), ...steps, ...tips];

  const toggle = (ids: string[], isChosen: boolean) =>
    setChosen((chosen) => {
      const next = new Set(chosen);
      for (const id of ids) {
        if (isChosen) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const choices = (lines: { id: string; text: string }[]) =>
    lines.map(({ id, text }) => (
      <Checkbox
        key={id}
        label={text}
        checked={chosen.has(id)}
        onChange={({ target }) => toggle([id], target.checked)}
      />
    ));

  function handleSplit() {
    const count = all.filter(({ id }) => chosen.has(id)).length;
    if (count === 0) return setProblem("Zaznacz, co należy do drugiego przepisu.");
    if (count === all.length) return setProblem("Zostaw coś w pierwszym przepisie.");
    setProblem(null);
    const arePhotosUnclear = draft.content.problems.includes("PHOTOS_UNCLEAR");
    replace.mutate(
      {
        drafts: [draft],
        makeParts: () => splitRecipe({ form, open, arePhotosUnclear }, chosen, name),
        key: JSON.stringify([form, open, [...chosen], name]),
      },
      {
        onDone: () => {
          onReplaced();
          returnToPage(router, importPath(recognition.id));
        },
      },
    );
  }

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      title="Podziel na dwa przepisy"
      actions={
        <>
          <Button pending={replace.isPending} onClick={handleSplit}>
            {replace.isPending ? "Dzielę…" : "Podziel przepis"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Zostaw jeden przepis
          </Button>
        </>
      }
    >
      <p>Zaznacz wszystko, co należy do drugiego przepisu. Zdjęcia zostaną przy obu.</p>
      <TextInput
        label="Nazwa drugiego przepisu"
        autoComplete="off"
        value={name}
        onChange={({ target }) => setName(target.value)}
      />
      {groups.map(({ id, name, ingredients }) => {
        const ids = ingredients.map((line) => line.id);
        return (
          <fieldset key={id} className="min-w-0">
            <legend className="text-control font-medium">
              {name?.trim() || "Składniki"}
            </legend>
            {ids.length > 1 && (
              <Checkbox
                label={<strong>Wszystkie</strong>}
                aria-label={`Wszystkie: ${name?.trim() || "Składniki"}`}
                checked={ids.every((line) => chosen.has(line))}
                onChange={({ target }) => toggle(ids, target.checked)}
              />
            )}
            {choices(ingredients)}
          </fieldset>
        );
      })}
      {steps.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="text-control font-medium">Sposób przygotowania</legend>
          {choices(steps)}
        </fieldset>
      )}
      {tips.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="text-control font-medium">Wskazówki</legend>
          {choices(tips)}
        </fieldset>
      )}
      <div role="alert" className="empty:hidden">
        {(problem ?? replace.error) && (
          <FieldError>{problem ?? errorMessage(replace.error)}</FieldError>
        )}
      </div>
    </Dialog>
  );
}
