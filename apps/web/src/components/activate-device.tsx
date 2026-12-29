"use client";

import { activateDeviceEndpoint, deviceTokenSchema } from "@przepisy/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/error-messages";
import { ApiError } from "@/lib/api/client";
import { DEVICE_SESSION_KEY, useDeviceSession } from "@/lib/device-session";
import { useTokenFromAddress } from "@/lib/use-token-from-address";
import { OpeningMessage } from "./opening-message";
import { RequestAccess } from "./request-access";
import { Button } from "./ui/button";
import { ErrorMessage } from "./ui/feedback";
import { AppTitle, PageHeading } from "./ui/headings";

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
  if (token === null) return <RequestAccess />;

  const isUnusable =
    !deviceTokenSchema.safeParse(token).success ||
    (activation.error instanceof ApiError &&
      activation.error.code === "SETUP_LINK_INVALID" &&
      activation.variables?.token === token);
  if (isUnusable) {
    return (
      <div role="alert">
        <PageHeading>Ten link już nie działa</PageHeading>
        <p className="mt-6">Poproś o nowy link aktywacyjny.</p>
      </div>
    );
  }

  return (
    <>
      <AppTitle />
      <p className="mt-6 mb-10">
        Naciśnij przycisk, aby otwierać książkę kucharską na tym urządzeniu.
      </p>
      <Button pending={activation.isPending} onClick={() => activation.mutate({ token })}>
        Otwórz książkę
      </Button>
      {activation.error && (
        <div className="mt-6">
          <ErrorMessage>{errorMessage(activation.error)}</ErrorMessage>
        </div>
      )}
    </>
  );
}
