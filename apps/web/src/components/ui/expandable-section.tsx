"use client";

import { type ReactNode, useId, useState } from "react";
import { Icon } from "./icon";

type ExpandableSectionProps = {
  title: string;
  /** Adds "(nieobowiązkowe)" to the title. */
  optional?: boolean;
  children: ReactNode;
  defaultOpen?: boolean;
  headingLevel?: 2 | 3;
};

export function ExpandableSection({
  title,
  optional = false,
  children,
  defaultOpen = false,
  headingLevel = 3,
}: ExpandableSectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const id = useId();
  const Heading = `h${headingLevel}` as const;

  return (
    <div className="rounded-control border border-border bg-surface">
      <Heading>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={() => setIsOpen(!isOpen)}
          className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-4 rounded-control px-5 py-3 text-left font-bold"
        >
          <span className="min-w-0">
            {title}
            {optional && (
              <span className="font-normal text-text-secondary"> (nieobowiązkowe)</span>
            )}
          </span>
          <span
            className={`text-primary transition-transform ${isOpen ? "rotate-180" : ""}`}
          >
            <Icon name="expand" size="large" />
          </span>
        </button>
      </Heading>
      <div id={id} hidden={!isOpen} className="px-5 pt-1 pb-5">
        {children}
      </div>
    </div>
  );
}
