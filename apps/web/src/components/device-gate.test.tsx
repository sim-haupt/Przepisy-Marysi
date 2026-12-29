import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { createQueryClient, DEVICE_SESSION_KEY } from "@/lib/device-session";
import { DeviceGate } from "./device-gate";

const authorized = () => Response.json({ status: "authorized" });
const rejected = () =>
  Response.json(
    { error: { code: "DEVICE_NOT_AUTHORIZED", message: "x", requestId: "1" } },
    { status: 401 },
  );
const offline = () => {
  throw new TypeError("Failed to fetch");
};

let answer: () => Response;

function renderGate(children = <p>Sernik</p>) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve().then(() =>
        url.endsWith("/access-request") ? Response.json({ status: "none" }) : answer(),
      ),
    ),
  );
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  render(
    <QueryClientProvider client={queryClient}>
      <DeviceGate>{children}</DeviceGate>
    </QueryClientProvider>,
  );
  return queryClient;
}

it("opens the cookbook on an authorized device", async () => {
  answer = authorized;
  renderGate();
  expect(screen.queryByText("Sernik")).not.toBeInTheDocument();
  expect(await screen.findByText("Sernik")).toBeInTheDocument();
});

it("shows only a way to ask for access on any other device", async () => {
  answer = rejected;
  renderGate();
  expect(await screen.findByText("To jest prywatna książka kucharska.")).toBeVisible();
  expect(screen.getByLabelText("Twoje imię")).toBeVisible();
  expect(screen.queryByText("Sernik")).not.toBeInTheDocument();
  expect(screen.getAllByRole("button")).toHaveLength(1);
});

it("does not call a device unauthorized when the connection is lost", async () => {
  answer = offline;
  renderGate();
  const retry = await screen.findByRole("button", { name: "Spróbuj ponownie" });
  expect(screen.queryByText(/prywatna/)).not.toBeInTheDocument();
  answer = authorized;
  await userEvent.click(retry);
  expect(await screen.findByText("Sernik")).toBeInTheDocument();
});

it("stays open when the connection is lost later", async () => {
  answer = authorized;
  const queryClient = renderGate();
  await screen.findByText("Sernik");
  answer = offline;
  await act(() => queryClient.invalidateQueries({ queryKey: DEVICE_SESSION_KEY }));
  expect(screen.getByText("Sernik")).toBeInTheDocument();
});

it("closes and forgets loaded recipes when any request finds access revoked", async () => {
  function Recipe() {
    const { data } = useQuery({
      queryKey: ["recipe"],
      queryFn: () => {
        if (answer === authorized) return "Sernik";
        throw new ApiError("DEVICE_NOT_AUTHORIZED", { status: 401 });
      },
    });
    return <p>{data}</p>;
  }
  answer = authorized;
  const queryClient = renderGate(<Recipe />);
  await screen.findByText("Sernik");
  localStorage.setItem("recipe-draft:new", "{}");
  localStorage.setItem("appearance", "dark");

  answer = rejected;
  await act(() => queryClient.invalidateQueries({ queryKey: ["recipe"] }));
  expect(await screen.findByText("To jest prywatna książka kucharska.")).toBeVisible();
  expect(queryClient.getQueryData(["recipe"])).toBeUndefined();
  expect(Object.keys(localStorage)).toEqual(["appearance"]);
});
