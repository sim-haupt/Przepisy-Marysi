import type { ReactNode } from "react";
import { ButtonLink } from "../ui/button";
import { PageHeading } from "../ui/headings";
import { ReadingColumn } from "../ui/page";
import { BackButton } from "./back-button";

/** Holds the address of a part that a later phase builds, and says so plainly. */
export function UnfinishedPage({
  title,
  children,
  back,
}: {
  title: string;
  /** What will be possible here. */
  children: ReactNode;
  back?: string;
}) {
  return (
    <ReadingColumn>
      {back && <BackButton fallback={back} />}
      <PageHeading>{title}</PageHeading>
      <p className="mt-6 font-bold">Ta część książki nie jest jeszcze gotowa.</p>
      <p className="mt-2 mb-8">{children}</p>
      <ButtonLink variant="secondary" icon="recipe" href="/">
        Zobacz przepisy
      </ButtonLink>
    </ReadingColumn>
  );
}
