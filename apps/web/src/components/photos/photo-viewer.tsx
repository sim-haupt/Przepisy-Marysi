"use client";

import type { Photo } from "@przepisy/shared";
import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { useConnection } from "@/lib/offline/connection";
import { photoAddress } from "@/lib/photos";
import {
  fit,
  MAX_SCALE,
  move,
  type Point,
  type View,
  WHOLE,
  zoom,
  ZOOM_STEP,
} from "@/lib/zoom";
import { Button, IconButton, IconDownloadLink } from "../ui/button";
import { ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { FullscreenDialog } from "../ui/modal";

export const pageLabel = (index: number, count: number) =>
  count > 1 ? `Strona ${index + 1} z ${count}` : "Oryginalny przepis";

/** Shows the photographs of an original recipe as large as the screen, and larger. */
export function PhotoViewer({
  photos,
  index,
  onChange,
}: {
  photos: Photo[];
  /** The photograph on the screen. Null while the viewer is closed. */
  index: number | null;
  onChange: (index: number | null) => void;
}) {
  const photo = index === null ? undefined : photos[index];
  return (
    <FullscreenDialog
      open={photo !== undefined}
      onClose={() => onChange(null)}
      title={pageLabel(index ?? 0, photos.length)}
    >
      {photo && index !== null && (
        <OnePhoto
          key={photo.id}
          photo={photo}
          alt={`Oryginał przepisu, strona ${index + 1}`}
          count={photos.length}
          previous={index > 0 ? () => onChange(index - 1) : undefined}
          next={index < photos.length - 1 ? () => onChange(index + 1) : undefined}
        />
      )}
    </FullscreenDialog>
  );
}

const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: 1, y: 0 },
  ArrowRight: { x: -1, y: 0 },
  ArrowUp: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: -1 },
};
/** How far one press of an arrow key moves an enlarged photograph, in pixels. */
const KEY_STEP = 80;

/** One photograph that can be enlarged and moved. It fills the height of its parent. */
export function OnePhoto({
  photo,
  alt,
  count,
  previous,
  next,
}: {
  photo: Photo;
  alt: string;
  count: number;
  /** Missing at the ends. */
  previous?: () => void;
  next?: () => void;
}) {
  const image = photo.images.at(-1)!;
  const frame = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, Point>());
  const [view, setView] = useState<View>(WHOLE);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const isOnline = useConnection() === "online";

  function change(apply: (view: View, ...sizes: Parameters<typeof fit>) => View) {
    const box = frame.current!.getBoundingClientRect();
    const size = { width: box.width, height: box.height };
    setView((view) => apply(view, fit(image, size), size));
  }
  const zoomBy = (factor: number, point?: Point) =>
    change((view, fitted, frame) => zoom(view, factor, fitted, frame, point));
  const moveBy = (by: Point) =>
    change((view, fitted, frame) => move(view, by, fitted, frame));

  // --- Fingers: one moves the enlarged photograph, two also change its size -----------

  function position(event: PointerEvent): Point {
    const box = frame.current!.getBoundingClientRect();
    return {
      x: event.clientX - box.left - box.width / 2,
      y: event.clientY - box.top - box.height / 2,
    };
  }
  /** The middle of all fingers, and how far apart they are. */
  function grip() {
    const all = [...fingers.current.values()];
    const [a, b] = all;
    const sum = all.reduce((sum, p) => ({ x: sum.x + p.x, y: sum.y + p.y }));
    return {
      middle: { x: sum.x / all.length, y: sum.y / all.length },
      distance: a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0,
    };
  }
  function handleDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // A third finger has no meaning.
    if (fingers.current.size === 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, position(event));
  }
  function handleMove(event: PointerEvent) {
    if (!fingers.current.has(event.pointerId)) return;
    const before = grip();
    fingers.current.set(event.pointerId, position(event));
    const after = grip();
    moveBy({ x: after.middle.x - before.middle.x, y: after.middle.y - before.middle.y });
    if (before.distance > 0 && after.distance > 0) {
      zoomBy(after.distance / before.distance, after.middle);
    }
  }
  const handleUp = (event: PointerEvent) => fingers.current.delete(event.pointerId);

  function handleKey(event: KeyboardEvent) {
    const arrow = ARROWS[event.key];
    if (event.key === "+" || event.key === "=") zoomBy(ZOOM_STEP);
    else if (event.key === "-") zoomBy(1 / ZOOM_STEP);
    else if (arrow) moveBy({ x: arrow.x * KEY_STEP, y: arrow.y * KEY_STEP });
    else return;
    event.preventDefault();
  }

  return (
    <>
      {/* The buttons below do the same as the fingers. The keys are for a keyboard alone. */}
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions */}
      <div
        ref={frame}
        data-photo-frame
        role="group"
        aria-label="Zdjęcie. Strzałki przesuwają powiększone zdjęcie."
        // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
        tabIndex={0}
        onKeyDown={handleKey}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        className={`relative min-h-32 grow touch-none overflow-hidden rounded-tile bg-surface-subtle select-none focus-visible:-outline-offset-3 ${view.scale > 1 ? "cursor-grab active:cursor-grabbing" : ""}`}
      >
        {state !== "failed" && (
          // Private photographs come from the API with a cookie, as in RecipeImage.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={attempt}
            src={photoAddress(image.url)}
            alt={alt}
            draggable={false}
            onLoad={() => setState("ready")}
            onError={() => setState("failed")}
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            }}
            className="pointer-events-none absolute inset-0 size-full object-contain"
          />
        )}
        {state === "loading" && (
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div className="rounded-control bg-surface-card p-4">
              <LoadingIndicator>Wczytuję zdjęcie…</LoadingIndicator>
            </div>
          </div>
        )}
        {state === "failed" && (
          <div className="absolute inset-0 flex items-center justify-center overflow-auto p-4">
            <ErrorMessage
              action={
                <Button
                  icon="retry"
                  onClick={() => {
                    setState("loading");
                    setAttempt(attempt + 1);
                  }}
                >
                  Spróbuj ponownie
                </Button>
              }
            >
              Nie udało się wczytać zdjęcia. Sprawdź internet.
            </ErrorMessage>
          </div>
        )}
      </div>
      {/* Two groups, so that buttons that belong together stay in one row on a phone. */}
      <div className="flex flex-wrap items-center justify-center gap-x-6">
        {count > 1 && (
          <div className="flex flex-wrap justify-center">
            <StepButton icon="previous" label="Poprzednie" onClick={previous} />
            <StepButton icon="open" label="Następne" onClick={next} />
          </div>
        )}
        <div className="flex flex-wrap justify-center">
          <StepButton
            icon="zoom-out"
            label="Pomniejsz"
            onClick={view.scale > 1 ? () => zoomBy(1 / ZOOM_STEP) : undefined}
          />
          <StepButton
            icon="zoom-in"
            label="Powiększ"
            onClick={view.scale < MAX_SCALE ? () => zoomBy(ZOOM_STEP) : undefined}
          />
          {isOnline && (
            <IconDownloadLink
              href={photoAddress(photo.originalUrl)}
              label="Pobierz"
              name="Pobierz oryginał"
            />
          )}
        </div>
        {!isOnline && (
          <p className="text-small">
            Pobranie dużego zdjęcia wymaga połączenia z internetem.
          </p>
        )}
      </div>
    </>
  );
}

/** Not `disabled` without `onClick`, because a button that has reached the end keeps the focus. */
function StepButton({
  icon,
  label,
  onClick,
}: {
  icon: "previous" | "open" | "zoom-in" | "zoom-out";
  label: string;
  onClick?: () => void;
}) {
  return (
    <IconButton
      icon={icon}
      label={label}
      aria-disabled={onClick ? undefined : true}
      onClick={onClick}
    />
  );
}
