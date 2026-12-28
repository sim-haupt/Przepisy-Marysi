import { LoaderCircle } from "lucide-react";

export function OpeningMessage() {
  return (
    <p role="status" className="flex items-start gap-3">
      <LoaderCircle
        aria-hidden
        className="mt-0.5 size-7 shrink-0 motion-safe:animate-spin"
      />
      Otwieram książkę kucharską…
    </p>
  );
}
