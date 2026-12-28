import { ConnectionStatus } from "@/components/connection-status";
import { AppTitle } from "@/components/ui/headings";

/** Temporary page. The recipe list replaces it. */
export default function HomePage() {
  return (
    <>
      <AppTitle>Przepisy Marysi</AppTitle>
      <p className="mt-6 mb-10">Tu powstaje Twoja książka kucharska.</p>
      <ConnectionStatus />
    </>
  );
}
