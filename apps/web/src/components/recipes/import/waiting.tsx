"use client";

import { useState } from "react";
import { readDraft, readPastedText } from "@/lib/recipe-drafts";
import { ButtonLink } from "../../ui/button";

/** Says that a text was pasted here before and not sent yet. */
export function WaitingText() {
  const [isWaiting] = useState(() => readPastedText().trim() !== "");
  if (!isWaiting) return null;
  return (
    <span className="block font-medium text-accent-text">
      Czeka tu tekst, którego jeszcze nie odczytano.
    </span>
  );
}

/** The way back to photographs that were added before and not sent yet. */
export function WaitingPhotos() {
  const [isWaiting] = useState(
    () => (readDraft("photos")?.form.originalPhotos.length ?? 0) > 0,
  );
  if (!isWaiting) return null;
  return (
    <div className="flex flex-col items-start gap-4 rounded-card surface-card p-5">
      <p className="font-medium">Czekają tu zdjęcia, których jeszcze nie odczytano.</p>
      <ButtonLink icon="photos" href="/dodaj/zdjecia">
        Wróć do zdjęć
      </ButtonLink>
    </div>
  );
}
