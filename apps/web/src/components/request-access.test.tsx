import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { createQueryClient } from "@/lib/device-session";
import { DeviceGate } from "./device-gate";

const refused = (code: string, status: number) =>
  Response.json({ error: { code, message: "x", requestId: "1" } }, { status });

/** A small stand-in for the API, whose owner has not answered yet. */
function openCookbook() {
  const api = { status: "none", name: "", mailWorks: true, asked: [] as unknown[] };
  vi.stubGlobal("fetch", (url: string, { method, body }: RequestInit) => {
    if (url.endsWith("/device-session")) {
      return Promise.resolve(
        api.status === "granted"
          ? Response.json({ status: "authorized" })
          : refused("DEVICE_NOT_AUTHORIZED", 401),
      );
    }
    if (method === "POST") {
      if (!api.mailWorks) return Promise.resolve(refused("EMAIL_NOT_SENT", 503));
      const { name } = JSON.parse(body as string) as { name: string };
      api.asked.push(name);
      Object.assign(api, { status: "waiting", name });
    }
    return Promise.resolve(Response.json({ status: api.status, name: api.name }));
  });
  const client = createQueryClient();
  render(
    <QueryClientProvider client={client}>
      <DeviceGate>
        <p>Sernik</p>
      </DeviceGate>
    </QueryClientProvider>,
  );
  return { api, client };
}

it("asks for access and opens the cookbook once it is granted", async () => {
  const { api, client } = openCookbook();
  const button = await screen.findByRole("button", { name: "Poproś o dostęp" });
  await userEvent.click(button);
  expect(screen.getByText("Wpisz swoje imię.")).toBeVisible();
  expect(api.asked).toEqual([]);

  await userEvent.type(screen.getByLabelText("Twoje imię"), "Maria{Enter}");
  expect(await screen.findByText("Prośba o dostęp została wysłana.")).toBeVisible();
  expect(screen.queryByText("Sernik")).not.toBeInTheDocument();

  await userEvent.click(
    screen.getByRole("button", { name: "Wyślij prośbę jeszcze raz" }),
  );
  await vi.waitFor(() => expect(api.asked).toEqual(["Maria", "Maria"]));

  api.status = "granted";
  await act(() => client.invalidateQueries({ queryKey: ["access-request"] }));
  expect(await screen.findByText("Sernik")).toBeInTheDocument();
});

it("keeps the name when the request could not be sent", async () => {
  const { api } = openCookbook();
  api.mailWorks = false;
  await userEvent.type(await screen.findByLabelText("Twoje imię"), "Maria{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Nie udało się wysłać prośby.",
  );
  expect(screen.getByLabelText("Twoje imię")).toHaveValue("Maria");
});
