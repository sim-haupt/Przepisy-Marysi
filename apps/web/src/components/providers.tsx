"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ApiError } from "@/lib/api/client";

function shouldRetry(failureCount: number, error: Error) {
  // Asking again cannot fix a request that the API has rejected.
  const status = error instanceof ApiError ? error.details.status : undefined;
  if (status !== undefined && status < 500) return false;
  return failureCount < 2;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: shouldRetry } } }),
  );
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
