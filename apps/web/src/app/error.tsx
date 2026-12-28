"use client";

import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/ui/headings";
import { StandalonePage } from "@/components/ui/page";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <StandalonePage>
      <PageHeading>Coś poszło nie tak</PageHeading>
      <p className="mt-6 mb-10">Spróbuj otworzyć tę stronę jeszcze raz.</p>
      <Button onClick={reset}>Spróbuj ponownie</Button>
    </StandalonePage>
  );
}
