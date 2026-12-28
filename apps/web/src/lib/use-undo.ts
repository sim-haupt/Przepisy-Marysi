import { useCallback, useEffect, useRef } from "react";
import { useToast } from "@/components/ui/toast";

/** Offers "Cofnij" for something that was just removed, as long as the page is open. */
export function useUndo() {
  const showToast = useToast();
  const isOffered = useRef(false);

  useEffect(
    () => () => {
      // Outside the page, "Cofnij" would do nothing.
      if (isOffered.current) showToast(null);
    },
    [showToast],
  );

  const offer = useCallback(
    (message: string, undo: () => void) => {
      isOffered.current = true;
      showToast({
        message,
        action: {
          label: "Cofnij",
          onPress: () => {
            isOffered.current = false;
            undo();
          },
        },
      });
    },
    [showToast],
  );

  /** Another toast has taken its place. */
  const forget = useCallback(() => {
    isOffered.current = false;
  }, []);

  return { offer, forget };
}

export type OfferUndo = ReturnType<typeof useUndo>["offer"];
