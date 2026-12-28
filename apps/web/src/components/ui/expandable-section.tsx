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
    <div className="rounded-tile surface-default">
      <Heading>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={() => setIsOpen(!isOpen)}
          className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-4 rounded-tile px-5 py-3 text-left text-control font-medium"
        >
          <span className="min-w-0">
            {title}
            {optional && (
              <span className="font-normal text-ink-secondary"> (nieobowiązkowe)</span>
            )}
          </span>
          <span
            className={`text-ink-secondary transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          >
            <Icon name="expand" />
          </span>
        </button>
      </Heading>
      <div id={id} hidden={!isOpen} className="px-5 pt-1 pb-5">
        {children}
      </div>
    </div>
  );
}
