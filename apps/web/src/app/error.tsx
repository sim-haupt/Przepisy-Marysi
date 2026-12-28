"use client";

import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/ui/headings";
import { StandalonePage } from "@/components/ui/page";

export default function ErrorPage() {
  return (
    <StandalonePage>
      <PageHeading>Coś poszło nie tak</PageHeading>
      <p className="mt-6 mb-10">Spróbuj otworzyć tę stronę jeszcze raz.</p>
      {/* Drawing the page again would not help when a file of an older version is missing. Unfinished
          recipes are kept on the device, so nothing is lost by loading it anew. */}
      <Button onClick={() => window.location.reload()}>Spróbuj ponownie</Button>
    </StandalonePage>
  );
}
