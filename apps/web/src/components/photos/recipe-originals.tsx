"use client";

import type { Photo } from "@przepisy/shared";
import { useState } from "react";
import { photoSources } from "@/lib/photos";
import { PhotoViewer } from "./photo-viewer";

/** The photographed original on the page of a recipe. A press opens a page large. */
export function RecipeOriginals({ photos }: { photos: Photo[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  return (
    <>
      <p className="text-small text-ink-secondary">
        Dotknij zdjęcia, żeby je powiększyć albo pobrać.
      </p>
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-4">
        {photos.map((photo, index) => (
          <li key={photo.id}>
            <button
              type="button"
              onClick={() => setOpenIndex(index)}
              className="flex w-full cursor-zoom-in flex-col gap-2 rounded-card surface-default p-2 text-center font-medium text-accent-text transition-colors hover:bg-surface-elevated"
            >
              {/* The whole page, because its edges can hold a part of the recipe. */}
              <span className="block aspect-3/4 overflow-hidden rounded-tile bg-surface-subtle">
                {/* Private photographs come from the API with a cookie, as in RecipeImage. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  {...photoSources(photo)}
                  sizes="(min-width: 40rem) 14rem, 50vw"
                  alt=""
                  loading="lazy"
                  className="size-full object-contain"
                />
              </span>
              <span>Strona {index + 1}</span>
            </button>
          </li>
        ))}
      </ol>
      <PhotoViewer photos={photos} index={openIndex} onChange={setOpenIndex} />
    </>
  );
}
