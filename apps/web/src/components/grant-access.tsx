"use client";

import { deviceTokenSchema, grantAccessEndpoint } from "@przepisy/shared";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/error-messages";
import { useTokenFromAddress } from "@/lib/use-token-from-address";
import { OpeningMessage } from "./opening-message";
import { Button } from "./ui/button";
import { ErrorMessage } from "./ui/feedback";
import { PageHeading } from "./ui/headings";

/**
 * Opened by the owner from the email. It waits for a button, because mail programs open links
 * on their own to check them.
 */
export function GrantAccess() {
  const token = useTokenFromAddress();
  const grant = useMutation({
    mutationFn: (body: { token: string }) => api.request(grantAccessEndpoint, { body }),
    networkMode: "always",
  });
  const isAnswered = grant.variables?.token === token;

  if (token === undefined) return <OpeningMessage />;

  if (isAnswered && grant.data) {
    return (
      <div role="status">
        <PageHeading>Dostęp został przyznany.</PageHeading>
        <p className="mt-6">
          {grant.data.name}: książka kucharska otworzy się na tym urządzeniu sama. Możesz
          zamknąć tę stronę.
        </p>
      </div>
    );
  }

  const isUnusable =
    !deviceTokenSchema.safeParse(token).success ||
    (isAnswered &&
      grant.error instanceof ApiError &&
      grant.error.code === "GRANT_LINK_INVALID");
  if (token === null || isUnusable) {
    return (
      <div role="alert">
        <PageHeading>Ten link już nie działa</PageHeading>
        <p className="mt-6">
          Użyj linku z najnowszej wiadomości albo poproś tę osobę o wysłanie prośby
          jeszcze raz.
        </p>
      </div>
    );
  }

  return (
    <>
      <PageHeading>Prośba o dostęp do książki kucharskiej</PageHeading>
      <p className="mt-6 mb-10">
        Osoba z wiadomości e-mail będzie mogła czytać, zmieniać i usuwać przepisy na swoim
        urządzeniu.
      </p>
      <Button pending={grant.isPending} onClick={() => grant.mutate({ token })}>
        Zezwól na dostęp
      </Button>
      {isAnswered && grant.error && (
        <div className="mt-6">
          <ErrorMessage>{errorMessage(grant.error)}</ErrorMessage>
        </div>
      )}
    </>
  );
}
