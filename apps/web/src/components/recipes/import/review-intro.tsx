import type { DraftProblem, Recognition, RecognitionDraft } from "@przepisy/shared";
import { isTyped, missingParts } from "@/lib/import-review";
import type { RecipeForm } from "@/lib/recipe-form";
import { Icon } from "../../ui/icon";
import { DOUBT_AREA } from "./doubt-note";

const MISSING: Record<DraftProblem, string> = {
  NAME_MISSING: "Nie znaleziono nazwy przepisu. Wpisz ją.",
  INGREDIENTS_MISSING: "Nie znaleziono składników. Wpisz je.",
  STEPS_MISSING: "Nie znaleziono sposobu przygotowania. Wpisz go.",
  PHOTOS_UNCLEAR:
    "Nie wiadomo, które zdjęcia należą do tego przepisu. Niepotrzebne możesz usunąć na dole.",
};

/** What the user has to do here, and what the AI could not find. */
export function ReviewIntro({
  recognition,
  draft,
  form,
  openCount,
}: {
  recognition: Recognition;
  draft: RecognitionDraft;
  form: RecipeForm;
  /** Uncertain places that are not settled yet. */
  openCount: number;
}) {
  const remarks = [
    ...missingParts(draft.content, form).map((problem) => MISSING[problem]),
    // With several recipes, the list shows them.
    ...(recognition.drafts.length === 1 ? recognition.warnings : []),
  ];
  return (
    <div className="flex flex-col gap-4">
      {!isTyped(draft) && <p>Sprawdź, czy wszystko zostało dobrze odczytane.</p>}
      <p role="status" className="font-medium empty:hidden">
        {openCount > 0 && `Miejsca do sprawdzenia: ${openCount}.`}
      </p>
      {remarks.length > 0 && <Remarks remarks={remarks} />}
    </div>
  );
}

export function Remarks({ remarks }: { remarks: string[] }) {
  return (
    <div className={`flex items-start gap-3 ${DOUBT_AREA}`}>
      <span className="mt-0.5 text-warning">
        <Icon name="warning" size="medium" />
      </span>
      <div className="flex min-w-0 flex-col gap-2">
        {remarks.map((remark, index) => (
          <p key={index}>{remark}</p>
        ))}
      </div>
    </div>
  );
}
