import type { RecognitionDraft } from "@przepisy/shared";
import { useRef } from "react";
import { type NewDraft, type ReviewedPart, toNewDraft } from "./import-review";
import { removeDraft, reviewDraftName, writeDraft } from "./recipe-drafts";
import { useReplaceDrafts } from "./recognitions";

type Replacement = {
  /** The recipes that go. */
  drafts: RecognitionDraft[];
  /** Makes those that come in their place. */
  makeParts: () => ReviewedPart[];
  /** The same for the same choice of the user. */
  key: string;
};

/**
 * Merges or splits recipes of an import. The API stores the texts. Notes, categories, tags and
 * the photograph of the dish have no place there before the review, and stay on this device.
 */
export function useReplaceRecipes(recognitionId: string) {
  const replace = useReplaceDrafts(recognitionId);
  /** The last attempt. The same request with the same ids does no harm when its answer got lost. */
  const last = useRef<{ key: string; parts: ReviewedPart[]; created: NewDraft[] }>(null);

  function mutate(
    { drafts, makeParts, key }: Replacement,
    { onDone }: { onDone: () => void },
  ) {
    if (replace.isPending) return;
    const contents = drafts.map(({ content }) => content);
    if (last.current?.key !== key) {
      const parts = makeParts();
      const created = parts.map((part) => toNewDraft(part, contents));
      last.current = { key, parts, created };
    }
    const { parts, created } = last.current;

    // Written before, so that nothing is missing whenever the new recipes appear.
    parts.forEach(({ form }, index) => {
      const { id } = created[index]!;
      writeDraft(reviewDraftName(id), { form, base: null, recipeId: id, confirmed: [] });
    });
    const goingOn = new Set(parts.flatMap(({ open }) => open.map(({ id }) => id)));
    replace.mutate(
      {
        replaces: drafts.map(({ id }) => id),
        drafts: created,
        settled: contents
          .flatMap(({ uncertainties }) => uncertainties.map(({ id }) => id))
          .filter((id) => !goingOn.has(id)),
      },
      {
        onSuccess: () => {
          drafts.forEach(({ id }) => removeDraft(reviewDraftName(id)));
          onDone();
        },
      },
    );
  }
  return { ...replace, mutate };
}
