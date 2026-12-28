import Link from "next/link";

export default function NotFoundPage() {
  return (
    <>
      <h1 className="font-heading text-4xl">Nie ma takiej strony</h1>
      <p className="mt-6">
        <Link href="/" className="inline-block py-3 font-semibold text-accent underline">
          Wróć na stronę główną
        </Link>
      </p>
    </>
  );
}
