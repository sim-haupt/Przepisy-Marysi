"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { type Connection, useConnection } from "@/lib/offline/connection";
import { useSyncStatus } from "@/lib/offline/synchronize";
import { readKeptRecipes, useDrafts } from "@/lib/recipe-drafts";
import { Icon } from "../ui/icon";

const TEXTS: Record<Exclude<Connection, "online">, { copy: string; nothing: string }> = {
  offline: {
    copy: "Brak internetu. Możesz korzystać z zapisanych przepisów.",
    nothing: "Brak internetu. Przepisy pokażą się, gdy połączenie wróci.",
  },
  unavailable: {
    copy: "Książka kucharska chwilowo nie odpowiada. Możesz korzystać z zapisanych przepisów.",
    nothing: "Książka kucharska chwilowo nie odpowiada. Spróbuj ponownie za kilka minut.",
  },
};

/** Says quietly that there is no connection, or that a recipe needs a decision. */
export function ConnectionNotice() {
  const connection = useConnection();
  const { recipes } = useSyncStatus();
  const pathname = usePathname();
  const needsDecision = useDrafts(() =>
    readKeptRecipes().some(({ draft }) => draft.waiting?.problem),
  );
  const text =
    connection !== "online" && TEXTS[connection][recipes.kept > 0 ? "copy" : "nothing"];
  return (
    // Always on the page, because screen readers miss a region that has just appeared.
    <div role="status" className="print:hidden">
      {text && <Notice>{text}</Notice>}
      {/* The pages behind it show the recipe itself. */}
      {!text && needsDecision && !/^\/(?:dodaj|przepisy)/.test(pathname) && (
        <Notice>
          Jeden z przepisów nie jest jeszcze zapisany w książce.{" "}
          <Link
            href="/dodaj"
            className="font-medium underline decoration-1 underline-offset-4"
          >
            Zobacz, co zrobić
          </Link>
        </Notice>
      )}
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="mx-auto mb-4 flex w-fit items-start gap-3 rounded-tile surface-card px-5 py-3 text-control">
      <span className="mt-0.5 text-accent-text">
        <Icon name="offline" />
      </span>
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Beside something that works only with a connection. Nothing while there is one. */
export function OnlineOnlyNote() {
  if (useConnection() === "online") return null;
  return (
    <span className="block text-small text-ink-secondary">
      Ta funkcja wymaga połączenia z internetem.
    </span>
  );
}
