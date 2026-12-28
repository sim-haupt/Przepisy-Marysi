"use client";

import { Button } from "@/components/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <>
      <h1 className="font-heading text-4xl">Coś poszło nie tak</h1>
      <p className="mt-6 mb-10">Spróbuj otworzyć tę stronę jeszcze raz.</p>
      <Button onClick={reset}>Spróbuj ponownie</Button>
    </>
  );
}
