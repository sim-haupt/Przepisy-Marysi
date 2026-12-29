"use client";

import { type ReactNode, useRef } from "react";
import { useHasCamera } from "@/lib/use-has-camera";
import { Button } from "../ui/button";

/**
 * What the window for choosing files offers. Safari turns every photograph into a HEIC file
 * when this list names HEIC, and gives the original only for "image/*". Other browsers do not
 * always count HEIC as an image. The API checks the files in any case.
 */
const acceptedFiles = () =>
  /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? "image/*" : "image/*,.heic,.heif";

/** An invisible field for files and a function that opens it. */
export function useFileInput(
  onPick: (files: File[]) => void,
  { camera = false, multiple = false }: { camera?: boolean; multiple?: boolean } = {},
): { input: ReactNode; open: () => void } {
  const field = useRef<HTMLInputElement>(null);
  return {
    open: () => field.current?.click(),
    input: (
      <input
        ref={field}
        type="file"
        hidden
        // The rear camera, which photographs what lies on the table.
        capture={camera ? "environment" : undefined}
        accept={acceptedFiles()}
        multiple={multiple}
        data-photo-input={camera ? "camera" : "gallery"}
        onChange={({ target }) => {
          const files = [...(target.files ?? [])];
          // Otherwise, choosing the same file again would not count as a change.
          target.value = "";
          if (files.length > 0) onPick(files);
        }}
      />
    ),
  };
}

type PhotoPickerProps = {
  onPick: (files: File[]) => void;
  /** Allows several photographs from the gallery. The camera takes one at a time. */
  multiple?: boolean;
  cameraLabel: string;
  galleryLabel: string;
  /** The one that stands out. */
  first?: "camera" | "gallery" | "none";
  /** Offers one of the two and not the other. */
  only?: "camera" | "gallery";
  /** Another way to get a photograph, beside these two. */
  children?: ReactNode;
};

/** Takes a photograph with the camera, or chooses from those on the device. */
export function PhotoPicker({
  onPick,
  multiple = false,
  cameraLabel,
  galleryLabel,
  first = "none",
  only,
  children,
}: PhotoPickerProps) {
  const hasCamera = useHasCamera();
  const camera = useFileInput(onPick, { camera: true });
  const gallery = useFileInput(onPick, { multiple });
  const cameraButton = (only ? only === "camera" : hasCamera) && (
    <Button
      key="camera"
      variant={first === "camera" ? "primary" : "secondary"}
      icon="camera"
      onClick={camera.open}
    >
      {cameraLabel}
    </Button>
  );
  const galleryButton = only !== "camera" && (
    <Button
      key="gallery"
      variant={
        first === "gallery" || (first === "camera" && !hasCamera)
          ? "primary"
          : "secondary"
      }
      icon="photos"
      onClick={gallery.open}
    >
      {galleryLabel}
    </Button>
  );
  return (
    <div className="flex flex-wrap gap-3 *:grow *:basis-full sm:*:basis-auto">
      {first === "gallery"
        ? [galleryButton, cameraButton]
        : [cameraButton, galleryButton]}
      {children}
      {camera.input}
      {gallery.input}
    </div>
  );
}
