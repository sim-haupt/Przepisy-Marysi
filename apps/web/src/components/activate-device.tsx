"use client";

import { activateDeviceEndpoint, deviceTokenSchema } from "@przepisy/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/error-messages";
import { ApiError } from "@/lib/api/client";
import { DEVICE_SESSION_KEY, useDeviceSession } from "@/lib/device-session";
import { Button } from "./button";
import { OpeningMessage } from "./opening-message";
import { PrivateNotice } from "./private-notice";

/**
 * Takes the token out of the address, and out of the browser history with it. Returns
 * undefined until the page has run in the browser, and null when the address has none.
 */
function useTokenFromAddress(): string | null | undefined {
  const [token, setToken] = useState<string | null>();

  useEffect(() => {
    function takeToken() {
      const found = window.location.hash.slice(1);
      if (found) {
        window.history.replaceState(window.history.state, "", window.location.pathname);
      }
      setToken((previous) => found || (previous ?? null));
    }
    takeToken();
    // Opening a second link in the same tab changes only this part of the address.
    window.addEventListener("hashchange", takeToken);
    return () => window.removeEventListener("hashchange", takeToken);
  }, []);

  return token;
}

/**
 * Redeems a setup link. It waits for a button, because messaging apps and mail filters open
 * links on their own and would use up the link.
 */
export function ActivateDevice() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const token = useTokenFromAddress();
  const session = useDeviceSession();
  const activation = useMutation({
    mutationFn: (body: { token: string }) =>
      api.request(activateDeviceEndpoint, { body }),
    onSuccess: (result) => queryClient.setQueryData(DEVICE_SESSION_KEY, result),
    networkMode: "always",
  });

  // Also when an authorized device opens its old link again: it just gets to the recipes.
  const isAuthorized = Boolean(session.data) && !session.error;
  useEffect(() => {
    if (isAuthorized) router.replace("/");
  }, [isAuthorized, router]);

  if (isAuthorized || session.isPending || token === undefined) return <OpeningMessage />;
  if (token === null) return <PrivateNotice />;

  const isUnusable =
    !deviceTokenSchema.safeParse(token).success ||
    (activation.error instanceof ApiError &&
      activation.error.code === "SETUP_LINK_INVALID" &&
      activation.variables?.token === token);
  if (isUnusable) {
    return (
      <div role="alert">
        <h1 className="font-heading text-4xl">Ten link już nie działa</h1>
        <p className="mt-6">Poproś o nowy link aktywacyjny.</p>
      </div>
    );
  }

  return (
    <>
      <h1 className="font-heading text-4xl">Przepisy Marysi</h1>
      <p className="mt-6 mb-10">
        Naciśnij przycisk, aby otwierać książkę kucharską na tym urządzeniu.
      </p>
      <Button
        disabled={activation.isPending}
        onClick={() => activation.mutate({ token })}
      >
        Otwórz książkę
      </Button>
      {activation.error && (
        <p role="alert" className="mt-6">
          {errorMessage(activation.error)}
        </p>
      )}
    </>
  );
}
