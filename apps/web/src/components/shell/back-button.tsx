"use client";

import { useRouter } from "next/navigation";
import { Button } from "../ui/button";

/**
 * Returns to where the user came from, with its search, filters and place on the page.
 * Someone who opened the address directly gets to `fallback` instead.
 */
export function BackButton({ fallback }: { fallback: string }) {
  const router = useRouter();

  function goBack() {
    // The list of entries contains only pages of this site. Older browsers do not have it.
    const navigation = "navigation" in window ? window.navigation : undefined;
    if (navigation?.canGoBack ?? window.history.length > 1) router.back();
    else router.push(fallback);
  }

  return (
    <div className="-ml-3">
      <Button variant="text" icon="back" onClick={goBack}>
        Wstecz
      </Button>
    </div>
  );
}
