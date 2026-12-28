"use client";

import { useState } from "react";
import { readDraft, readPastedText } from "@/lib/recipe-drafts";

/** Says that photographs or a text were added here before and not sent yet. */
export function WaitingNote({ kind }: { kind: "photos" | "text" }) {
  const [isWaiting] = useState(() =>
    kind === "text"
      ? readPastedText().trim() !== ""
      : (readDraft("photos")?.form.originalPhotos.length ?? 0) > 0,
  );
  if (!isWaiting) return null;
  return (
    <span className="block font-medium text-accent-text">
      {kind === "text"
        ? "Czeka tu tekst, którego jeszcze nie odczytano."
        : "Czekają tu zdjęcia, których jeszcze nie odczytano."}
    </span>
  );
}
