/** A recipe notebook with a wooden spoon on its cover. Always beside the name. */
export function BrandMark() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className="size-11 shrink-0">
      <rect x="4" y="2" width="32" height="36" rx="5" className="fill-primary" />
      <path d="M11 2v36" strokeWidth="2.5" className="stroke-accent" />
      <ellipse cx="23.5" cy="13.5" rx="5" ry="6.5" className="fill-on-primary" />
      <path
        d="M23.5 18v13.5"
        strokeWidth="2.75"
        strokeLinecap="round"
        className="stroke-on-primary"
      />
    </svg>
  );
}
