"use client";

import { useState } from "react";

/**
 * A plate seen from above, with the first letter of the recipe. Photographs are optional, so
 * this has to look like a choice and not like something missing.
 */
export function ImagePlaceholder({ title }: { title: string }) {
  return (
    <svg
      viewBox="0 0 160 120"
      aria-hidden
      className="size-full bg-surface-subtle font-light select-none"
    >
      <circle cx="80" cy="60" r="46" className="fill-surface-elevated" />
      <circle
        cx="80"
        cy="60"
        r="31"
        strokeWidth="0.75"
        className="fill-surface-elevated stroke-divider"
      />
      <text
        x="80"
        y="60"
        dy="0.36em"
        textAnchor="middle"
        fontSize="30"
        className="fill-ink-secondary"
      >
        {title.trim().charAt(0).toLocaleUpperCase("pl")}
      </text>
    </svg>
  );
}

type RecipeImageProps = {
  title: string;
  src?: string | null;
  /** Other sizes of the same photograph, and the width at which it is shown. */
  srcSet?: string;
  sizes?: string;
  /** Empty when the title is beside the image, because it would be read twice. */
  alt?: string;
};

/** Fills its container. Shows the placeholder without a photograph or when it fails to load. */
export function RecipeImage({ title, src, srcSet, sizes, alt = "" }: RecipeImageProps) {
  const [failedSrc, setFailedSrc] = useState<string>();

  if (!src || src === failedSrc) return <ImagePlaceholder title={title} />;
  return (
    // Private photographs come from the API with a cookie, which next/image cannot send.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={alt}
      loading="lazy"
      sizes={sizes}
      srcSet={srcSet}
      src={src}
      decoding="async"
      onError={() => setFailedSrc(src)}
      className="size-full object-cover"
    />
  );
}
