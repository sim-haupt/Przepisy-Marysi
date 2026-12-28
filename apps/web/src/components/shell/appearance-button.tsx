"use client";

import { useState } from "react";
import { DisplaySettings } from "../display-settings";
import { RoundButton } from "../ui/button";
import { BottomSheet } from "../ui/modal";

/** "Aa" at the top of every page: how large the text is, and light or dark. */
export function AppearanceButton() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <RoundButton
        label="Aa: wygląd i wielkość tekstu"
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        <span className="text-[min(1.1875rem,24px)] tracking-tight">Aa</span>
      </RoundButton>
      <BottomSheet
        open={isOpen}
        onClose={() => setIsOpen(false)}
        title="Wygląd i wielkość tekstu"
      >
        <DisplaySettings />
      </BottomSheet>
    </>
  );
}
