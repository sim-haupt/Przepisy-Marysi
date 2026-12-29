"use client";

import { useRouter } from "next/navigation";
import { RoundButton } from "../ui/button";
import { Icon } from "../ui/icon";

type BackButtonProps = {
  /**
   * The page behind this one. "Wstecz" returns to where the user came from, with its search,
   * filters and place. Someone who opened the address directly gets to this page instead.
   */
  to: string;
};

export function BackButton({ to }: BackButtonProps) {
  const router = useRouter();

  function goBack() {
    // The list of entries contains only pages of this site. Older browsers do not have it.
    const navigation = "navigation" in window ? window.navigation : undefined;
    if (navigation?.canGoBack ?? window.history.length > 1) router.back();
    else router.push(to);
  }

  return (
    <RoundButton label="Wstecz" onClick={goBack}>
      <Icon name="back" />
    </RoundButton>
  );
}
