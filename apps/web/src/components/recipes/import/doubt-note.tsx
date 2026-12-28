import type { Doubt } from "@/lib/import-review";
import { Button } from "../../ui/button";
import { Icon } from "../../ui/icon";

/** What the user compares the recipe with. */
export type SourceKind = "photos" | "text";

const HAS_QUANTITY = /[\d¼-¾⅐-⅞]|^\[\?\]/;

function question({ part, originalFragment }: Doubt, source: SourceKind): string {
  const what =
    part === "name"
      ? "tę nazwę"
      : part === "group"
        ? "nazwę tej grupy"
        : part === "step"
          ? "ten krok"
          : part === "tip"
            ? "tę wskazówkę"
            : part === "recipe"
              ? "ten fragment"
              : HAS_QUANTITY.test(originalFragment.trim())
                ? "tę ilość"
                : "ten składnik";
  return `Sprawdź ${what} ${source === "photos" ? "na zdjęciu" : "we wklejonym tekście"}.`;
}

const SETTLED = { confirmed: "Potwierdzone.", corrected: "Poprawione.", removed: "" };

/** Explains one uncertain place, right below its field, and lets the user settle it. */
export function DoubtNote({
  doubt,
  source,
  onShowSource,
  onConfirm,
}: {
  doubt: Doubt;
  source: SourceKind;
  onShowSource: () => void;
  onConfirm: () => void;
}) {
  if (doubt.state !== "open") {
    return (
      <p
        data-doubt={doubt.id}
        // The button that was pressed has disappeared, so the focus moves here.
        tabIndex={-1}
        className="flex items-center gap-2 text-small font-medium text-accent-text outline-none"
      >
        <Icon name="success" />
        {SETTLED[doubt.state]}
      </p>
    );
  }
  const { originalFragment, suggestedReading, reason } = doubt;
  return (
    <div data-doubt={doubt.id} data-open-doubt className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-warning">
          <Icon name="warning" size="medium" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-medium">{question(doubt, source)}</p>
          {reason && <p>{reason}</p>}
          {originalFragment && <p>Widać: „{originalFragment}”</p>}
          {suggestedReading && <p>Może to być: „{suggestedReading}”</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          icon={source === "photos" ? "zoom-in" : "paste"}
          onClick={onShowSource}
        >
          {source === "photos" ? "Zobacz na zdjęciu" : "Zobacz tekst"}
        </Button>
        <Button variant="secondary" icon="check" onClick={onConfirm}>
          Zostaw tak, jak jest
        </Button>
      </div>
    </div>
  );
}

/** The amber background of a field with an open doubt. */
export const DOUBT_AREA = "rounded-tile bg-warning-soft p-4 forced-colors:border-2";
