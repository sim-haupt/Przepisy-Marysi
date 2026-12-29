"use client";

import { accessRequestEndpoint, requestAccessEndpoint } from "@przepisy/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/error-messages";
import { DEVICE_SESSION_KEY } from "@/lib/device-session";
import { OpeningMessage } from "./opening-message";
import { Button } from "./ui/button";
import { ErrorMessage } from "./ui/feedback";
import { TextInput } from "./ui/field";
import { PageHeading } from "./ui/headings";

const ACCESS_REQUEST_KEY = ["access-request"];
const CHECK_EVERY_MS = 10_000;

/**
 * All that a device without access gets to see. It asks the owner, waits, and opens the cookbook
 * by itself when access is granted.
 */
export function RequestAccess() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const request = useQuery({
    queryKey: ACCESS_REQUEST_KEY,
    queryFn: ({ signal }) => api.request(accessRequestEndpoint, { signal }),
    refetchInterval: ({ state }) =>
      state.data?.status === "waiting" ? CHECK_EVERY_MS : false,
    networkMode: "always",
  });
  const sending = useMutation({
    mutationFn: (body: { name: string }) => api.request(requestAccessEndpoint, { body }),
    onSuccess: async (result) => {
      // An answer that is on its way still knows nothing of this request.
      await queryClient.cancelQueries({ queryKey: ACCESS_REQUEST_KEY });
      queryClient.setQueryData(ACCESS_REQUEST_KEY, result);
    },
    networkMode: "always",
  });

  const isGranted = request.data?.status === "granted";
  useEffect(() => {
    if (isGranted) void queryClient.invalidateQueries({ queryKey: DEVICE_SESSION_KEY });
  }, [isGranted, queryClient]);

  if (request.isPending || isGranted) return <OpeningMessage />;

  const error = sending.error && (
    <ErrorMessage>{errorMessage(sending.error)}</ErrorMessage>
  );

  if (request.data?.status === "waiting") {
    const { name: askedAs } = request.data;
    return (
      <>
        <div role="status">
          <PageHeading>Prośba o dostęp została wysłana.</PageHeading>
          <p className="mt-6">
            Gdy dostaniesz zgodę, książka kucharska otworzy się tutaj sama. Możesz zamknąć
            tę stronę i wrócić później.
          </p>
        </div>
        <div className="mt-8 flex flex-col items-start gap-6">
          {error}
          <Button
            variant="secondary"
            pending={sending.isPending}
            onClick={() => sending.mutate({ name: askedAs })}
          >
            Wyślij prośbę jeszcze raz
          </Button>
        </div>
      </>
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setIsChecked(true);
    if (!sending.isPending && name.trim()) sending.mutate({ name });
  }

  return (
    <>
      <PageHeading>To jest prywatna książka kucharska.</PageHeading>
      <p className="mt-6">
        Wpisz swoje imię i poproś o dostęp. Na tym urządzeniu wystarczy zrobić to raz.
      </p>
      <form noValidate onSubmit={submit} className="mt-8 flex flex-col gap-6">
        <TextInput
          label="Twoje imię"
          name="name"
          autoComplete="given-name"
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={isChecked && !name.trim() ? "Wpisz swoje imię." : undefined}
        />
        {error}
        <Button type="submit" pending={sending.isPending}>
          Poproś o dostęp
        </Button>
      </form>
    </>
  );
}
