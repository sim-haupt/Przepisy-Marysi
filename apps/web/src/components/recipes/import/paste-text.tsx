"use client";

import { MAX_RECOGNITION_TEXT } from "@przepisy/shared";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { readPastedText, writePastedText } from "@/lib/recipe-drafts";
import { importPath, useStartRecognition } from "@/lib/recognitions";
import { TopBar } from "../../shell/top-bar";
import { Button } from "../../ui/button";
import { FieldError, TextArea } from "../../ui/field";
import { PageHeading } from "../../ui/headings";
import { ActionBar, ReadingColumn } from "../../ui/page";

/** A recipe from a message or a web page. The AI puts it in order. */
export function PasteText() {
  const router = useRouter();
  const [text, setText] = useState(readPastedText);
  const [showProblem, setShowProblem] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const isSent = useRef(false);
  const start = useStartRecognition();
  const isBusy = start.isPending || start.isSuccess;

  useEffect(() => {
    if (!isSent.current) writePastedText(text);
  }, [text]);

  const problem = !text.trim()
    ? "Wklej tekst przepisu."
    : text.trim().length > MAX_RECOGNITION_TEXT
      ? "Ten tekst jest za długi. Wklej tylko przepis."
      : undefined;

  function handleStart() {
    if (problem) {
      setShowProblem(true);
      field.current?.querySelector("textarea")?.focus();
      return;
    }
    start.mutate(
      { kind: "text", text: text.trim() },
      {
        onSuccess: ({ id }) => {
          isSent.current = true;
          writePastedText("");
          // "Wstecz" then leads to the ways of adding, which show the unfinished import.
          router.replace(importPath(id));
        },
      },
    );
  }

  return (
    <ReadingColumn>
      <TopBar back="/dodaj" title="Dodaj przepis" />
      <PageHeading>Wklej tekst</PageHeading>
      <div ref={field} className="mt-6 pb-10">
        <TextArea
          label="Wklej treść przepisu"
          hint="Skopiuj przepis z wiadomości albo ze strony i wklej go tutaj."
          large
          value={text}
          readOnly={isBusy}
          error={showProblem ? problem : undefined}
          onChange={({ target }) => setText(target.value)}
        />
      </div>
      <ActionBar>
        <div role="alert" className="empty:hidden">
          {start.isError && <FieldError>{errorMessage(start.error)}</FieldError>}
        </div>
        <Button fullWidth pending={isBusy} onClick={handleStart}>
          {isBusy ? "Wysyłam tekst…" : "Uporządkuj przepis"}
        </Button>
      </ActionBar>
    </ReadingColumn>
  );
}
