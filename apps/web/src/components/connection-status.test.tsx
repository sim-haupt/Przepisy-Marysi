import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ConnectionStatus } from "./connection-status";

const healthy = { status: "ok", database: "up", timestamp: "2026-12-28T10:00:00.000Z" };

it("explains a failure in Polish and recovers after a retry", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(Response.json(healthy)),
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ConnectionStatus />
    </QueryClientProvider>,
  );

  expect(screen.getByRole("status")).toHaveTextContent("Sprawdzam połączenie…");
  const retry = await screen.findByRole("button", { name: "Spróbuj ponownie" });
  expect(screen.getByRole("status")).toHaveTextContent("Brak połączenia.");

  await userEvent.click(retry);
  expect(await screen.findByText("Wszystko działa.")).toBeInTheDocument();
  expect(retry).not.toBeInTheDocument();
});
