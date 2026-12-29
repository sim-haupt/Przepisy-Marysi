import avatar from "./avatar.webp";

/**
 * A drawing of Marysia in a chef's hat. src/app/icon.png and src/app/apple-icon.png show her head
 * for the browser tab and the home screen. It has no words of its own, because the name is beside it.
 */
function BrandMark() {
  return (
    // Small already, and as a plain file it is kept for the time without a connection.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      src={avatar.src}
      width={avatar.width}
      height={avatar.height}
      className="h-14 w-auto shrink-0"
    />
  );
}

/** The mark beside a greeting, for the top of the main pages. */
export function Greeting({ isHeading }: { isHeading: boolean }) {
  const Title = isHeading ? "h1" : "p";
  return (
    <div className="flex min-w-0 items-center gap-3">
      <BrandMark />
      <div className="min-w-0">
        <Title className="font-greeting text-greeting">Witaj Mario!</Title>
        <p className="text-small text-ink-muted">Co dzisiaj pieczemy?</p>
      </div>
    </div>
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
