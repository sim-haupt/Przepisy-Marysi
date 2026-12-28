"use client";

import { type Label, MAX_LABEL_LENGTH } from "@przepisy/shared";
import { useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/error-messages";
import { type LabelKind, useSaveLabel } from "@/lib/labels";
import { Button } from "../ui/button";
import { TextInput } from "../ui/field";
import { Dialog } from "../ui/modal";
import { LABEL_TEXTS } from "./label-texts";

type LabelDialogProps = {
  kind: LabelKind;
  open: boolean;
  /** The one to rename. Without it, the dialog creates a new one. */
  label?: Label;
  onClose: () => void;
  onSaved: (label: Label) => void;
  /** Takes the one that already has this name. Without it, the dialog asks for another name. */
  onExisting?: (label: Label) => void;
};

/**
 * Asks for the name of a category or a tag, and saves it. Not a form element, because it also
 * opens inside the form of a recipe.
 */
export function LabelDialog({
  kind,
  open,
  label,
  onClose,
  onSaved,
  onExisting,
}: LabelDialogProps) {
  const texts = LABEL_TEXTS[kind];
  const save = useSaveLabel(kind);
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const field = useRef<HTMLDivElement>(null);

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    setName(label?.name ?? "");
    setError(undefined);
  }

  function explain(problem: string) {
    setError(problem);
    // Screen readers read the problem together with the field.
    field.current?.querySelector("input")?.focus();
  }

  function settleWith(existing: Label) {
    if (onExisting) onExisting(existing);
    else explain(texts.nameTaken(existing.name));
  }

  function submit() {
    if (save.isPending) return;
    const wanted = name.trim();
    if (!wanted) return explain(texts.nameMissing);
    if (wanted === label?.name) return onClose();
    const existing = save.find(wanted);
    if (existing && existing.id !== label?.id) return settleWith(existing);

    setError(undefined);
    save.mutate(
      { label: label ?? null, name: wanted },
      {
        onSuccess: onSaved,
        onError: (error) => {
          const isTaken = error instanceof ApiError && error.code === "NAME_TAKEN";
          const other = isTaken && save.find(wanted);
          if (other) settleWith(other);
          else explain(errorMessage(error));
        },
      },
    );
  }

  // While it is saving, the answer decides what happens next.
  const close = () => {
    if (!save.isPending) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={label ? texts.rename : texts.newLabel}
      actions={
        <>
          <Button pending={save.isPending} onClick={submit}>
            {save.isPending ? "Zapisuję…" : label ? "Zapisz nazwę" : texts.add}
          </Button>
          <Button variant="secondary" onClick={close}>
            Anuluj
          </Button>
        </>
      }
    >
      <div ref={field} data-initial-focus>
        <TextInput
          label={texts.field}
          hint={label ? undefined : texts.hint}
          error={error}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={MAX_LABEL_LENGTH}
          readOnly={save.isPending}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
        />
      </div>
    </Dialog>
  );
}
