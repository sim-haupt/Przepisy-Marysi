const BOOK =
  "M3 20.6C10.5 18.2 20.2 19.8 23 26.6V36.2C18.6 33.8 12.2 33.2 5.6 33.7V36.2C12.6 35.7 19 36.6 24 39.6C29 36.6 35.4 35.7 42.4 36.2V33.7C35.8 33.2 29.4 33.8 25 36.2V26.6C27.8 19.8 37.5 18.2 45 20.6V39.2C37.5 38.5 31 39.1 27 41.4C25 42.5 23 42.5 21 41.4C17 39.1 10.5 38.5 3 39.2Z";
const LEAVES =
  "M24.3 24C24.5 21.8 25 20 25.8 18.4C24.9 10.6 31.6 5.6 41 5.2C40.8 14.4 35.2 19.6 27.6 18.4C26.3 20 25.2 21.9 24.3 24ZM15.4 8.8C21.8 9.2 24.8 12.8 23.7 19.2C18 18.8 15 14.8 15.4 8.8Z";

/**
 * An open cookbook with two leaves. Its two colours follow the colour theme. The favicon in
 * src/app/icon.svg has the same shape.
 */
export function BrandMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className="size-10 shrink-0">
      <path d={BOOK} className="fill-brand-book" />
      <path d={LEAVES} className="fill-brand-leaves" />
    </svg>
  );
}

/** The mark beside the name of the cookbook. */
export function BrandName() {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <BrandMark />
      <span className="min-w-0">Przepisy Marysi</span>
    </span>
  );
}
