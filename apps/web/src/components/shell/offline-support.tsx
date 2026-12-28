"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { keepUp, updateCopyNow } from "@/lib/offline/keep-up";
import { readKeptRecipes } from "@/lib/recipe-drafts";
import { useToast } from "../ui/toast";

/** Keeps the copy of the recipes on this device up to date. Shows nothing. */
export function OfflineSupport() {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const pathname = usePathname();

  useEffect(
    () =>
      keepUp(queryClient, ({ name }) =>
        showToast({ message: `Przepis został zapisany: „${name}”.` }),
      ),
    [queryClient, showToast],
  );

  useEffect(() => {
    // Its form was open when the connection came back, and is closed now.
    const isWaiting = readKeptRecipes().some(
      ({ draft }) => draft.waiting?.problem === null,
    );
    if (isWaiting) void updateCopyNow();
  }, [pathname]);

  return null;
}
