"use client";

import type { Photo } from "@przepisy/shared";
import { OnePhoto, pageLabel, PhotoViewer } from "../../photos/photo-viewer";
import { Button } from "../../ui/button";
import { FullscreenDialog } from "../../ui/modal";
import type { SourceKind } from "./doubt-note";

type Source = {
  photos: Photo[];
  /** The pasted text. Null for photographs. */
  text: string | null;
};

const kindOf = ({ text }: Source): SourceKind => (text === null ? "photos" : "text");

function SourceText({ text }: { text: string }) {
  return (
    <div
      role="group"
      aria-label="Wklejony tekst"
      // Scrolls inside, so a keyboard has to reach it.
      // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
      tabIndex={0}
      className="min-h-0 grow overflow-auto rounded-image border border-border bg-surface p-4 whitespace-pre-wrap focus-visible:-outline-offset-3"
    >
      {text}
    </div>
  );
}

/** Opens the original over the whole screen. The form behind stays exactly where it was. */
export function SourceButton({ source, onOpen }: { source: Source; onOpen: () => void }) {
  if (source.text === null && source.photos.length === 0) return null;
  const isPhoto = kindOf(source) === "photos";
  return (
    <Button
      fullWidth
      variant="secondary"
      icon={isPhoto ? "photos" : "paste"}
      onClick={onOpen}
    >
      {isPhoto ? "Pokaż zdjęcie" : "Pokaż wklejony tekst"}
    </Button>
  );
}

type SourceProps = {
  source: Source;
  /** The page that was looked at last. */
  page: number;
  onPage: (page: number) => void;
};

export function SourceViewer({
  source,
  page,
  onPage,
  isOpen,
  onClose,
}: SourceProps & { isOpen: boolean; onClose: () => void }) {
  if (source.text !== null) {
    return (
      <FullscreenDialog open={isOpen} onClose={onClose} title="Wklejony tekst">
        <SourceText text={source.text} />
      </FullscreenDialog>
    );
  }
  return (
    <PhotoViewer
      photos={source.photos}
      index={isOpen ? page : null}
      onChange={(index) => (index === null ? onClose() : onPage(index))}
    />
  );
}

/** The original beside the form, on screens that are wide enough. It stays in view. */
export function SourcePanel({ source, page, onPage }: SourceProps) {
  const { photos, text } = source;
  const photo = photos[page];
  return (
    <aside
      aria-label="Oryginał"
      className="sticky top-4 hidden h-[calc(100dvh-var(--navigation-height,0px)-2rem)] flex-col gap-2 @min-[52rem]:flex"
    >
      {text !== null ? (
        <SourceText text={text} />
      ) : (
        photo && (
          <>
            {photos.length > 1 && (
              <p className="font-bold">{pageLabel(page, photos.length)}</p>
            )}
            <OnePhoto
              key={photo.images.at(-1)!.url}
              photo={photo}
              alt={`Oryginał przepisu, strona ${page + 1}`}
              count={photos.length}
              previous={page > 0 ? () => onPage(page - 1) : undefined}
              next={page < photos.length - 1 ? () => onPage(page + 1) : undefined}
            />
          </>
        )
      )}
    </aside>
  );
}
