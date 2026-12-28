"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { TextSizeSetting } from "../display-settings";
import { BrandMark } from "../ui/brand-mark";
import { IconButton } from "../ui/button";
import { BottomSheet } from "../ui/modal";

export function AppHeader() {
  const [isOpen, setIsOpen] = useState(false);
  // The name of the cookbook is the main heading of its first page, and only there.
  // It stops growing on narrow screens, where "Przepisy" would not fit into a line.
  const Title = usePathname() === "/" ? "h1" : "p";

  return (
    <header className="@container pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex max-w-[78rem] items-center justify-between gap-3 py-2 pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(1.25rem,env(safe-area-inset-left))] sm:px-8">
        <Title className="min-w-0 font-heading text-[min(1.5rem,8vw)] leading-tight font-semibold text-primary @min-[40rem]:text-app-title">
          <Link href="/" className="flex min-h-12 items-center gap-3 rounded-mark">
            <BrandMark />
            <span className="min-w-0">Przepisy Marysi</span>
          </Link>
        </Title>
        <IconButton
          icon="text-size"
          label="Tekst"
          aria-haspopup="dialog"
          onClick={() => setIsOpen(true)}
        />
      </div>
      <BottomSheet open={isOpen} onClose={() => setIsOpen(false)} title="Tekst">
        <TextSizeSetting />
      </BottomSheet>
    </header>
  );
}
