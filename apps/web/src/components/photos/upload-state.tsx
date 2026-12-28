"use client";

import { useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { canRetryUpload } from "@/lib/photos";
import type { Upload } from "@/lib/use-photo-uploads";
import { Button } from "../ui/button";
import { ProgressBar } from "../ui/feedback";
import { FieldError } from "../ui/field";
import { Icon } from "../ui/icon";

/** How far a photograph has come, or why it could not be added. */
export function UploadState({
  upload,
  onRetry,
}: {
  upload: Upload;
  onRetry: () => void;
}) {
  if (upload.error !== null) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2">
        <FieldError>{errorMessage(upload.error)}</FieldError>
        {canRetryUpload(upload.error) && (
          <Button variant="secondary" icon="retry" onClick={onRetry}>
            Spróbuj ponownie
          </Button>
        )}
      </div>
    );
  }
  // Once the file has arrived, the server needs a moment for it.
  return upload.progress < 1 ? (
    <ProgressBar label="Dodaję zdjęcie…" value={upload.progress} />
  ) : (
    <ProgressBar label="Przygotowuję zdjęcie…" />
  );
}

/** The chosen file. Not every browser can show a HEIC photograph before it is converted. */
export function UploadPreview({ upload }: { upload: Upload }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  if (failedUrl === upload.previewUrl) {
    return (
      <span className="flex size-full items-center justify-center bg-surface-subtle text-ink-secondary">
        <Icon name="photos" size="large" />
      </span>
    );
  }
  return (
    // A file on this device, which needs no optimization.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={upload.previewUrl}
      alt=""
      onError={() => setFailedUrl(upload.previewUrl)}
      className="size-full object-cover"
    />
  );
}
