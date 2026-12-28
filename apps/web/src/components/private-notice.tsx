import { PageHeading } from "./ui/headings";

/** All that a device without access gets to see. */
export function PrivateNotice() {
  return (
    <>
      <PageHeading>To jest prywatna książka kucharska.</PageHeading>
      <p className="mt-6">Aby uzyskać dostęp, otwórz link aktywacyjny.</p>
    </>
  );
}
