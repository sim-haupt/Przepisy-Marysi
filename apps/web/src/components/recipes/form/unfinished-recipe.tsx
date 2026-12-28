"use client";

import { type ReactNode, useState } from "react";
import { ConfirmDialog } from "../../ui/modal";
import { Button } from "../../ui/button";

type UnfinishedRecipeProps = {
  /** The name typed so far. Can be empty. */
  name: string;
  /** An edit of a saved recipe, and not a new one. */
  isEdit?: boolean;
  /** The way back to the form. */
  resume: ReactNode;
  onDiscard: () => void;
};

/** Offers to continue with what was typed and not saved. */
export function UnfinishedRecipe({
  name,
  isEdit = false,
  resume,
  onDiscard,
}: UnfinishedRecipeProps) {
  const [isAsking, setIsAsking] = useState(false);
  const discard = isEdit ? "Odrzuć zmiany" : "Usuń niedokończony przepis";

  return (
    <section
      aria-label="Niedokończony przepis"
      className="flex flex-col gap-4 rounded-control border-2 border-primary bg-surface p-5"
    >
      <div>
        <p className="font-bold">Masz niedokończony przepis. Chcesz do niego wrócić?</p>
        {name.trim() && <p className="mt-1">„{name.trim()}”</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {resume}
        <div className="-mx-3">
          <Button variant="text" onClick={() => setIsAsking(true)}>
            {discard}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={isAsking}
        onClose={() => setIsAsking(false)}
        title={isEdit ? "Odrzucić zmiany?" : "Usunąć niedokończony przepis?"}
        confirmLabel={discard}
        cancelLabel={isEdit ? "Zostaw zmiany" : "Zostaw przepis"}
        destructive
        onConfirm={() => {
          setIsAsking(false);
          onDiscard();
        }}
      >
        {isEdit
          ? "Niezapisane zmiany znikną. Przepis w książce zostanie taki, jaki jest."
          : "Tego, co jest już wpisane, nie da się potem odzyskać. Przepisy w książce zostaną."}
      </ConfirmDialog>
    </section>
  );
}
