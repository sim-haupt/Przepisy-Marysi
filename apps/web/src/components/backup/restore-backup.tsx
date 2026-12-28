"use client";

import type { BackupReport, Restoration, SimilarChoice } from "@przepisy/shared";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { useRestoration } from "@/lib/backup";
import { dayText, photoCountText, recipeCountText } from "@/lib/count-texts";
import { OnlineOnlyNote } from "../shell/connection-notice";
import { Button } from "../ui/button";
import { RadioGroup } from "../ui/choice";
import { Detail, Details } from "../ui/details";
import { ErrorMessage, LoadingIndicator, ProgressBar } from "../ui/feedback";
import { SectionHeading } from "../ui/headings";
import { groupProblems, REFUSALS } from "./backup-texts";

const NOTHING_CHANGED = "W książce nic się nie zmieniło.";

/** Brings recipes back from a file: choose it, see what is in it, and only then decide. */
export function RestoreBackup() {
  const restoration = useRestoration();
  const { query, progress, sendError, start, end } = restoration;
  const router = useRouter();
  const place = useRef<HTMLDivElement>(null);
  const current = query.data;
  const step =
    progress !== null
      ? "sending"
      : sendError
        ? "sending-failed"
        : (current?.state.step ?? "none");

  // The button that led to the next step is gone. Screen readers continue with what replaced it.
  const shownStep = useRef(step);
  useEffect(() => {
    const before = shownStep.current;
    shownStep.current = step;
    if (before !== step && before !== "none") place.current?.focus();
  }, [step]);

  const chooser = (label: string, variant?: "secondary") => (
    <FileButton
      variant={variant}
      onPick={(file) => {
        restoration.send(file);
      }}
    >
      {label}
    </FileButton>
  );

  function show(): ReactNode {
    if (progress !== null) {
      return (
        <Card>
          <ProgressBar label="Wczytuję plik…" value={progress} />
          <p>Nie zamykaj tej strony, dopóki plik się nie wczyta.</p>
          <div>
            <Button variant="secondary" onClick={() => restoration.cancelSending()}>
              Anuluj
            </Button>
          </div>
        </Card>
      );
    }
    if (sendError) {
      return (
        <ErrorMessage
          title="Nie udało się wczytać pliku."
          action={
            <div className="flex flex-wrap gap-3">
              <Button icon="retry" onClick={() => restoration.sendAgain()}>
                Spróbuj ponownie
              </Button>
              {chooser("Wybierz inny plik", "secondary")}
            </div>
          }
        >
          {errorMessage(sendError)} {NOTHING_CHANGED}
        </ErrorMessage>
      );
    }
    if (current === undefined) {
      if (!query.error) return <LoadingIndicator>Chwileczkę…</LoadingIndicator>;
      return (
        <ErrorMessage
          action={
            <Button
              variant="secondary"
              icon="retry"
              pending={query.isFetching}
              onClick={() => void query.refetch()}
            >
              Spróbuj ponownie
            </Button>
          }
        >
          {errorMessage(query.error)}
        </ErrorMessage>
      );
    }
    const forget = () => current && end.mutate(current.id);
    const state = current?.state;
    switch (state?.step) {
      // The page was left while the file was on its way. The browser does not have it any more.
      case undefined:
      case "uploading":
        return (
          <Card>
            <p>
              Wybierz plik ZIP z kopią. Najpierw zobaczysz, co w nim jest. Dopiero potem
              zdecydujesz, czy przywrócić przepisy.
            </p>
            <div>
              {chooser("Wybierz plik z kopią")}
              <OnlineOnlyNote />
            </div>
          </Card>
        );
      case "checking":
        return (
          <Card>
            <ProgressBar label="Sprawdzam plik…" value={state.progress} />
          </Card>
        );
      case "refused":
        return (
          <ErrorMessage
            title="Tego pliku nie można użyć."
            action={chooser("Wybierz inny plik")}
          >
            {REFUSALS[state.reason]} {NOTHING_CHANGED}
          </ErrorMessage>
        );
      case "ready":
      case "failed":
        return (
          <Report
            // Another file starts with the careful choice again.
            key={current!.id}
            report={state.report}
            hasFailed={state.step === "failed"}
            error={start.error ?? end.error}
            isStarting={start.isPending}
            onStart={(similar) => start.mutate({ id: current!.id, similar })}
            onCancel={forget}
          />
        );
      case "restoring":
        return (
          <Card>
            <ProgressBar label="Przywracam przepisy…" value={state.progress} />
            <p>
              Przepisy pojawią się w książce wszystkie naraz, gdy praca się skończy.
              Możesz w tym czasie zamknąć tę stronę.
            </p>
          </Card>
        );
      case "done":
        return (
          <Result
            result={state.result}
            onFinish={() => {
              forget();
              router.push("/");
            }}
          />
        );
    }
  }

  return (
    <div ref={place} tabIndex={-1} className="outline-none">
      {show()}
    </div>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5 rounded-card surface-card p-5">{children}</div>
  );
}

function FileButton({
  variant,
  onPick,
  children,
}: {
  variant?: "secondary";
  onPick: (file: File) => void;
  children: ReactNode;
}) {
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant={variant} icon="restore" onClick={() => field.current?.click()}>
        {children}
      </Button>
      <input
        ref={field}
        type="file"
        hidden
        // Some systems know only one of these.
        accept=".zip,application/zip,application/x-zip-compressed"
        data-backup-input
        onChange={({ target }) => {
          const [file] = target.files ?? [];
          // Otherwise, choosing the same file again would not count as a change.
          target.value = "";
          if (file) onPick(file);
        }}
      />
    </>
  );
}

const SIMILAR_OPTIONS: {
  value: SimilarChoice;
  label: string;
  description: string;
}[] = [
  {
    value: "skip",
    label: "Pomiń je",
    description: "Zostaną tylko przepisy, które są już w książce.",
  },
  {
    value: "add",
    label: "Dodaj je obok",
    description: "Będą miały w nazwie dopisek „(z kopii)”.",
  },
];

function Report({
  report,
  hasFailed,
  error,
  isStarting,
  onStart,
  onCancel,
}: {
  report: BackupReport;
  hasFailed: boolean;
  error: Error | null;
  isStarting: boolean;
  onStart: (similar: SimilarChoice) => void;
  onCancel: () => void;
}) {
  const [similar, setSimilar] = useState<SimilarChoice>("skip");
  const { similar: lookAlikes, newRecipes, photographsToRepair, problems } = report;
  const added = newRecipes + (similar === "add" ? lookAlikes.length : 0);
  const canRestore = added > 0 || photographsToRepair > 0;

  return (
    <div className="flex flex-col gap-6">
      {hasFailed && (
        <ErrorMessage title="Nie udało się przywrócić przepisów.">
          {NOTHING_CHANGED} Spróbuj ponownie za chwilę.
        </ErrorMessage>
      )}
      <Card>
        <SectionHeading id="contents" icon="backup">
          Kopia z dnia {dayText(report.createdAt)}
        </SectionHeading>
        <Details>
          <Detail label="Przepisy w pliku" value={report.recipes} />
          {report.trashedRecipes > 0 && (
            <Detail label="W tym z kosza" value={report.trashedRecipes} />
          )}
          <Detail label="Zdjęcia w pliku" value={report.photographs} />
          <Detail label="Są już w książce" value={report.alreadyPresent} />
          {lookAlikes.length > 0 && (
            <Detail label="Podobne do przepisów w książce" value={lookAlikes.length} />
          )}
          <Detail label="Nowe dla książki" value={report.newRecipes} />
          {photographsToRepair > 0 && (
            <Detail label="Zgubione zdjęcia do odzyskania" value={photographsToRepair} />
          )}
        </Details>
      </Card>

      {problems.length > 0 && (
        <Card>
          <SectionHeading id="problems" icon="warning">
            Problemy w pliku
          </SectionHeading>
          {groupProblems(problems).map(({ kind, text, recipes }) => (
            <div key={kind}>
              <p>{text}</p>
              <Names names={recipes} />
            </div>
          ))}
          <p>Wszystko inne można przywrócić.</p>
        </Card>
      )}

      {lookAlikes.length > 0 && (
        <Card>
          <SectionHeading id="similar" icon="recipe">
            Podobne przepisy
          </SectionHeading>
          <div>
            <p>
              Te przepisy z pliku są podobne do przepisów w książce, ale nie takie same:
            </p>
            <Names names={lookAlikes} />
          </div>
          <RadioGroup
            legend="Co z nimi zrobić?"
            hint="Przepisy, które są już w książce, zostaną bez zmian."
            options={SIMILAR_OPTIONS}
            value={similar}
            onChange={setSimilar}
          />
        </Card>
      )}

      {error && <ErrorMessage>{errorMessage(error)}</ErrorMessage>}
      <div className="flex flex-col gap-3">
        <p role="status">
          {added > 0
            ? `Do książki trafi: ${recipeCountText(added)}.`
            : photographsToRepair > 0
              ? `Do książki wróci: ${photoCountText(photographsToRepair)}.`
              : "Nie ma tu nic, czego brakowałoby w książce."}
          {report.trashedRecipes > 0 &&
            added > 0 &&
            " Przepisy z kosza wrócą do kosza na kolejne 30 dni."}
        </p>
        <div className="flex flex-wrap gap-3">
          {canRestore && (
            <Button icon="restore" pending={isStarting} onClick={() => onStart(similar)}>
              {isStarting
                ? "Zaczynam…"
                : added > 0
                  ? "Przywróć przepisy"
                  : "Przywróć zdjęcia"}
            </Button>
          )}
          <Button variant={canRestore ? "secondary" : "primary"} onClick={onCancel}>
            {canRestore ? "Anuluj" : "Zakończ"}
          </Button>
        </div>
      </div>
    </div>
  );
}

const SHOWN_NAMES = 10;

function Names({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  const hidden = names.length - SHOWN_NAMES;
  return (
    <ul className="mt-1 list-disc pl-6">
      {names.slice(0, SHOWN_NAMES).map((name, index) => (
        <li key={index} className="wrap-anywhere">
          {name}
        </li>
      ))}
      {hidden > 0 && <li>i jeszcze {hidden}</li>}
    </ul>
  );
}

type Done = Extract<Restoration["state"], { step: "done" }>["result"];

function Result({ result, onFinish }: { result: Done; onFinish: () => void }) {
  const { recipes, trashedRecipes, photographs, repairedPhotographs } = result;
  const unreadable = [...new Set(result.unreadablePhotographs)];
  return (
    <Card>
      <SectionHeading id="done" icon="success">
        {recipes > 0 ? "Przepisy są przywrócone" : "Gotowe"}
      </SectionHeading>
      <Details>
        <Detail label="Przywrócone przepisy" value={recipes} />
        {trashedRecipes > 0 && <Detail label="W tym do kosza" value={trashedRecipes} />}
        {result.skipped > 0 && (
          <Detail label="Pominięte przepisy" value={result.skipped} />
        )}
        <Detail label="Zdjęcia w tych przepisach" value={photographs} />
        {repairedPhotographs > 0 && (
          <Detail label="Odzyskane zgubione zdjęcia" value={repairedPhotographs} />
        )}
      </Details>
      {unreadable.length > 0 && (
        <div>
          <p>Te przepisy wróciły bez części zdjęć, bo nie da się ich odczytać:</p>
          <Names names={unreadable} />
        </div>
      )}
      <div>
        <Button icon="recipe" onClick={onFinish}>
          Zobacz przepisy
        </Button>
      </div>
    </Card>
  );
}
