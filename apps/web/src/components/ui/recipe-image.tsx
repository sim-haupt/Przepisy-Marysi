"use client";

import { useId, useState } from "react";

const LEFT_PAGE = "M80 29C70 21 48 20 26 23v70c22-3 44-2 54 6z";
const RIGHT_PAGE = "M80 29c10-8 32-9 54-6v70c-22-3-44-2-54 6z";

/**
 * An open recipe notebook with squared pages and the first letter of the recipe.
 * Photographs are optional, so this has to look like a choice and not like something missing.
 */
export function ImagePlaceholder({ title }: { title: string }) {
  const squares = useId();
  return (
    <svg
      viewBox="0 0 160 120"
      aria-hidden
      className="size-full bg-linen font-heading font-semibold select-none"
    >
      <defs>
        <pattern id={squares} width="6" height="6" patternUnits="userSpaceOnUse">
          <path
            d="M6 0H0v6"
            fill="none"
            strokeWidth="0.7"
            className="stroke-paper-line"
          />
        </pattern>
      </defs>
      <path
        d="M22 28h116v70c-24-3-48-2-58 6-10-8-34-9-58-6z"
        strokeWidth="4"
        strokeLinejoin="round"
        className="fill-primary stroke-primary"
      />
      {[LEFT_PAGE, RIGHT_PAGE].map((page) => (
        <g key={page}>
          <path d={page} className="fill-paper" />
          <path d={page} fill={`url(#${squares})`} />
        </g>
      ))}
      <path
        d="M36 22v70M124 22v70"
        strokeWidth="1.2"
        className="fill-none stroke-accent"
      />
      <path d="M80 29v70" strokeWidth="1.2" className="stroke-control" />
      <text x="102" y="71" textAnchor="middle" fontSize="36" className="fill-primary">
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
