import type { useRouter } from "next/navigation";

/**
 * Leaves a form for a page. If the user came from that page, this goes back to it. A second
 * entry in the history would make "Wstecz" lead to the same page again.
 */
export function returnToPage(router: ReturnType<typeof useRouter>, path: string) {
  // Older browsers do not have the list of entries.
  const navigation = "navigation" in window ? window.navigation : undefined;
  const index = navigation?.currentEntry?.index ?? 0;
  const previous = navigation?.entries()[index - 1]?.url;
  if (previous && new URL(previous).pathname === path) router.back();
  else router.replace(path);
}
