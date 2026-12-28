"use client";

import { healthEndpoint } from "@przepisy/shared";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, LoaderCircle, RotateCw } from "lucide-react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/error-messages";
import { Button } from "./button";

/** Temporary: shows that the page, the API and the database work together. */
export function ConnectionStatus() {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => api.request(healthEndpoint, { signal }),
  });

  return (
    <div className="flex flex-col items-start gap-5">
      <p role="status" className="flex items-start gap-3">
        {data && !error ? (
          <>
            <CircleCheck aria-hidden className="mt-0.5 size-7 shrink-0 text-success" />
            Wszystko działa.
          </>
        ) : isFetching ? (
          <>
            <LoaderCircle
              aria-hidden
              className="mt-0.5 size-7 shrink-0 motion-safe:animate-spin"
            />
            Sprawdzam połączenie…
          </>
        ) : (
          <>
            <CircleAlert aria-hidden className="mt-0.5 size-7 shrink-0 text-accent" />
            {errorMessage(error)}
          </>
        )}
      </p>
      {error && (
        <Button disabled={isFetching} onClick={() => void refetch()}>
          <RotateCw aria-hidden className="size-6" />
          Spróbuj ponownie
        </Button>
      )}
    </div>
  );
}
