"use client";

import type { Recognition, RecognitionDraft } from "@przepisy/shared";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { draftName } from "@/lib/import-review";
import {
  importPath,
  isReading,
  useExcludeDraft,
  useRecognition,
} from "@/lib/recognitions";
import { TopBar } from "../../shell/top-bar";
import { Button, ButtonLink } from "../../ui/button";
import { ErrorMessage, LoadingIndicator } from "../../ui/feedback";
import { FieldError } from "../../ui/field";
import { PageHeading } from "../../ui/headings";
import { ReadingColumn } from "../../ui/page";
import { FoundRecipes } from "./found-recipes";
import { NothingRead } from "./nothing-read";
import { ReadingState } from "./reading-state";
import { ReviewRecipe } from "./review-recipe";

/** An import: still reading, failed, one recipe to check, or a list of several. */
export function ImportPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <WithRecognition id={id} back="/dodaj">
      {(recognition, error) => {
        const [only, ...others] = recognition.drafts;
        if (isReading(recognition)) {
          return <ReadingState recognition={recognition} error={error} />;
        }
        if (!only) return <NothingRead recognition={recognition} />;
        if (others.length > 0) return <FoundRecipes recognition={recognition} />;
        return <OneDraft recognition={recognition} draft={only} />;
      }}
    </WithRecognition>
  );
}

/** One of several recipes of an import. */
export function ReviewPage() {
  const { id, draftId } = useParams<{ id: string; draftId: string }>();
  return (
    <WithRecognition id={id} back={importPath(id)}>
      {(recognition) => {
        const draft = recognition.drafts.find((one) => one.id === draftId);
        if (draft) return <OneDraft recognition={recognition} draft={draft} />;
        return (
          <Notice title="Tego przepisu już tu nie ma">
            <p>Został połączony z innym albo podzielony.</p>
            <ButtonLink href={importPath(id)}>Zobacz odczytane przepisy</ButtonLink>
          </Notice>
        );
      }}
    </WithRecognition>
  );
}

function WithRecognition({
  id,
  back,
  children,
}: {
  id: string;
  back: string;
  children: (recognition: Recognition, error: Error | null) => ReactNode;
}) {
  const { data, error, isFetching, refetch } = useRecognition(id);
  return (
    <>
      <ReadingColumn>
        <TopBar back={back} title="Dodaj przepis" />
      </ReadingColumn>
      {data ? (
        children(data, error)
      ) : (
        <ReadingColumn>
          <div className="mt-6">
            {error ? (
              <ErrorMessage
                action={
                  <Button
                    icon="retry"
                    pending={isFetching}
                    onClick={() => void refetch()}
                  >
                    Spróbuj ponownie
                  </Button>
                }
              >
                {errorMessage(error)}
              </ErrorMessage>
            ) : (
              <LoadingIndicator>Otwieram odczytany przepis…</LoadingIndicator>
            )}
          </div>
        </ReadingColumn>
      )}
    </>
  );
}

function OneDraft({
  recognition,
  draft,
}: {
  recognition: Recognition;
  draft: RecognitionDraft;
}) {
  const exclude = useExcludeDraft(recognition.id);
  const name = draftName(draft);
  if (draft.status === "PENDING_REVIEW") {
    return <ReviewRecipe key={draft.id} recognition={recognition} draft={draft} />;
  }
  if (draft.status === "SAVED") {
    return (
      <Notice title="Ten przepis jest już zapisany">
        <p>„{name}”</p>
        {draft.recipeId ? (
          <ButtonLink icon="recipe" href={`/przepisy/${draft.recipeId}`}>
            Zobacz przepis
          </ButtonLink>
        ) : (
          <p>Potem został usunięty z książki.</p>
        )}
      </Notice>
    );
  }
  return (
    <Notice title="Nie dodajesz tego przepisu">
      <p>„{name}” nie trafi do książki. Możesz jeszcze zmienić zdanie.</p>
      <Button
        pending={exclude.isPending}
        onClick={() => exclude.mutate({ draftId: draft.id, isExcluded: false })}
      >
        Przywróć przepis
      </Button>
      <ButtonLink variant="secondary" href="/dodaj">
        Dodaj inny przepis
      </ButtonLink>
      <div role="alert" className="empty:hidden">
        {exclude.isError && <FieldError>{errorMessage(exclude.error)}</FieldError>}
      </div>
    </Notice>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ReadingColumn>
      <PageHeading>{title}</PageHeading>
      <div className="mt-6 flex flex-col items-start gap-4">{children}</div>
    </ReadingColumn>
  );
}
