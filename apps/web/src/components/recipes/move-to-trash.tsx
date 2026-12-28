"use client";

import type { RecipeSummary } from "@przepisy/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { useMoveToTrash } from "@/lib/trash";
import { OnlineOnlyNote } from "../shell/connection-notice";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../ui/modal";
import { useToast } from "../ui/toast";

/** Deletes a recipe, after a question. It can be brought back from the trash. */
export function MoveToTrash({ recipe }: { recipe: Pick<RecipeSummary, "id" | "name"> }) {
  const router = useRouter();
  const showToast = useToast();
  const [isAsking, setIsAsking] = useState(false);
  const move = useMoveToTrash();

  return (
    <>
      <Button
        variant="destructive-soft"
        icon="delete"
        onClick={() => {
          move.reset();
          setIsAsking(true);
        }}
      >
        Przenieś do kosza
      </Button>
      <ConfirmDialog
        open={isAsking}
        onClose={() => {
          if (!move.isPending) setIsAsking(false);
        }}
        title="Przenieść przepis do kosza?"
        confirmLabel={move.isPending ? "Przenoszę…" : "Przenieś do kosza"}
        cancelLabel="Anuluj"
        destructive
        pending={move.isPending}
        error={move.isError ? errorMessage(move.error) : undefined}
        onConfirm={() =>
          move.mutate(recipe, {
            onSuccess: () => {
              showToast({ message: `Przepis „${recipe.name}” jest w koszu.` });
              // "Wstecz" must not lead to a recipe that is gone.
              router.replace("/");
            },
          })
        }
      >
        Możesz go przywrócić przez 30 dni.
        <OnlineOnlyNote />
      </ConfirmDialog>
    </>
  );
}
