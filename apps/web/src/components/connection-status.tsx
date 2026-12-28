"use client";

import { healthEndpoint } from "@przepisy/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/error-messages";
import { Button } from "./ui/button";
import { Icon } from "./ui/icon";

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
            <Icon name="success" size="large" />
            Wszystko działa.
          </>
        ) : isFetching ? (
          <>
            <Icon name="loading" size="large" />
            Sprawdzam połączenie…
          </>
        ) : (
          <>
            <Icon name="error" size="large" />
            {errorMessage(error)}
          </>
        )}
      </p>
      {error && (
        <Button icon="retry" pending={isFetching} onClick={() => void refetch()}>
          Spróbuj ponownie
        </Button>
      )}
    </div>
  );
}
