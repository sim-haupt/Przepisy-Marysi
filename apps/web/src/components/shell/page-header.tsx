import type { ReactNode, Ref } from "react";
import { PageHeading } from "../ui/headings";
import { AppearanceButton } from "./appearance-button";
import { BackButton } from "./back-button";

type PageHeaderProps = {
  /** The main heading of the page. It is not repeated below. */
  title: string;
  /** To move the focus to the heading. */
  titleRef?: Ref<HTMLDivElement>;
  /** Round controls to the left of "Aa". */
  children?: ReactNode;
};

/** The top of the pages that the navigation leads to, except the first one with its greeting. */
export function PageHeader({ title, titleRef, children }: PageHeaderProps) {
  return (
    <div className="mb-4 flex items-center gap-2 md:mb-5 md:gap-3">
      <BackButton to="/" />
      <div ref={titleRef} tabIndex={-1} className="min-w-0 grow outline-none">
        <PageHeading inHeader>{title}</PageHeading>
      </div>
      {children}
      <AppearanceButton />
    </div>
  );
}
