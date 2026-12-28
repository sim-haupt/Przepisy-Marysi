"use client";

import { useState } from "react";

/**
 * A blank page of a squared notebook with the first letter of the recipe. Photographs are
 * optional, so this has to look like a choice and not like something missing.
 */
export function ImagePlaceholder({ title }: { title: string }) {
  return (
    <div
      aria-hidden
      className="notebook-page flex size-full items-center justify-center overflow-hidden pl-7 font-heading text-initial font-semibold text-primary select-none"
    >
      {title.trim().charAt(0).toLocaleUpperCase("pl")}
    </div>
  );
}

type RecipeImageProps = {
  title: string;
  src?: string | null;
  /** Empty when the title is beside the image, because it would be read twice. */
  alt?: string;
};

/** Fills its container. Shows the placeholder without a photograph or when it fails to load. */
export function RecipeImage({ title, src, alt = "" }: RecipeImageProps) {
  const [failedSrc, setFailedSrc] = useState<string>();

  if (!src || src === failedSrc) return <ImagePlaceholder title={title} />;
  return (
    // Private photographs come from the API with a cookie, which next/image cannot send.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
      className="size-full object-cover"
    />
  );
}
