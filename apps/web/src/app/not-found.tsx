import { ButtonLink } from "@/components/ui/button";
import { PageHeading } from "@/components/ui/headings";
import { StandalonePage } from "@/components/ui/page";

export default function NotFoundPage() {
  return (
    <StandalonePage>
      <PageHeading>Nie ma takiej strony</PageHeading>
      <p className="mt-8">
        <ButtonLink href="/">Wróć na stronę główną</ButtonLink>
      </p>
    </StandalonePage>
  );
}
