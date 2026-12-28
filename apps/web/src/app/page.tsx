import { ConnectionStatus } from "@/components/connection-status";

/** Temporary page. The recipe list replaces it. */
export default function HomePage() {
  return (
    <>
      <h1 className="font-heading text-4xl sm:text-5xl">Przepisy Marysi</h1>
      <p className="mt-6 mb-10">Tu powstaje Twoja książka kucharska.</p>
      <ConnectionStatus />
    </>
  );
}
