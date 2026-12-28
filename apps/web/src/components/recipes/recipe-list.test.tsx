import type { RecipeSummary } from "@przepisy/shared";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { createQueryClient } from "@/lib/device-session";
import { checkConnection } from "@/lib/offline/connection";
import { ALL_RECIPES } from "@/lib/recipes";
import { RecipeList } from "./recipe-list";

const recipe = (number: number): RecipeSummary => ({
  id: `0198f1f4-0000-7000-8000-${String(number).padStart(12, "0")}`,
  name: `Przepis ${number}`,
  isFavourite: false,
  categories: [],
  dishPhoto: null,
});

let respond: (url: URL, init: RequestInit) => Response | Promise<Response>;

function show(firstAnswer: typeof respond) {
  respond = firstAnswer;
  vi.stubGlobal(
    "fetch",
    vi.fn((address: string, init: RequestInit) =>
      Promise.resolve().then(() => respond(new URL(address, "http://web.test"), init)),
    ),
  );
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  render(
    <QueryClientProvider client={queryClient}>
      <RecipeList selection={ALL_RECIPES} empty={<p>Pusto</p>} />
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  // Forgets that the connection was lost in the test before.
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({})));
  await checkConnection();
});

const offline = () => {
  throw new TypeError("Failed to fetch");
};

it("loads more on request, drops repeated recipes and moves the focus on", async () => {
  show((url) =>
    Response.json(
      url.searchParams.get("offset") === "0"
        ? { recipes: [recipe(1), recipe(2)], total: 4 }
        : { recipes: [recipe(2), recipe(3)], total: 4 },
    ),
  );
  await userEvent.click(await screen.findByRole("button", { name: "Pokaż więcej" }));
  expect(await screen.findByRole("link", { name: "Przepis 3" })).toHaveFocus();
  expect(screen.getAllByRole("link")).toHaveLength(3);
  expect(screen.queryByRole("button", { name: "Pokaż więcej" })).not.toBeInTheDocument();
});

it("keeps the loaded recipes when loading more fails", async () => {
  show((url) =>
    url.searchParams.get("offset") === "0"
      ? Response.json({ recipes: [recipe(1)], total: 2 })
      : offline(),
  );
  await userEvent.click(await screen.findByRole("button", { name: "Pokaż więcej" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Brak połączenia.");
  expect(screen.getByRole("link", { name: "Przepis 1" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Pokaż więcej" })).toBeInTheDocument();
});

it("explains a failure and recovers", async () => {
  show(offline);
  const retry = await screen.findByRole("button", { name: "Spróbuj ponownie" });
  respond = () => Response.json({ recipes: [], total: 0 });
  await userEvent.click(retry);
  expect(await screen.findByText("Pusto")).toBeInTheDocument();
});

it("fills the heart at once and turns it back when saving fails", async () => {
  let fail: () => void = () => undefined;
  show((_url, init) =>
    init.method === "PUT"
      ? new Promise((_, reject) => (fail = () => reject(new TypeError("offline"))))
      : Response.json({ recipes: [recipe(1)], total: 1 }),
  );
  const heart = await screen.findByRole("button", { name: "Do ulubionych: Przepis 1" });
  await userEvent.click(heart);
  await waitFor(() => expect(heart).toHaveAccessibleName("Ulubiony: Przepis 1"));
  fail();
  expect(await screen.findByRole("alert")).toHaveTextContent("Brak połączenia.");
  expect(heart).toHaveAccessibleName("Do ulubionych: Przepis 1");
});

it("shows what is really saved when several quick presses fail", async () => {
  const waiting: (() => void)[] = [];
  let saved = false;
  let isOnline = false;
  show((_url, init) => {
    if (init.method !== "PUT") {
      return Response.json({ recipes: [{ ...recipe(1), isFavourite: saved }], total: 1 });
    }
    const { isFavourite } = JSON.parse(init.body as string) as { isFavourite: boolean };
    return new Promise((resolve, reject) => {
      waiting.push(() => {
        if (!isOnline) return reject(new TypeError("offline"));
        saved = isFavourite;
        resolve(Response.json({ ...recipe(1), isFavourite }));
      });
    });
  });
  const heart = await screen.findByRole("button", { name: "Do ulubionych: Przepis 1" });
  const pressAndExpect = async (label: string) => {
    await userEvent.click(heart);
    await waitFor(() => expect(heart).toHaveAccessibleName(`${label}: Przepis 1`));
  };
  const answer = async (number: number) => {
    await waitFor(() => expect(waiting).toHaveLength(number));
    waiting[number - 1]!();
  };

  await pressAndExpect("Ulubiony");
  await pressAndExpect("Do ulubionych");
  await answer(1);
  await answer(2);
  expect(await screen.findByRole("alert")).toHaveTextContent("Brak połączenia.");
  expect(heart).toHaveAccessibleName("Do ulubionych: Przepis 1");

  // The first press is saved, and only the second one fails.
  isOnline = true;
  await pressAndExpect("Ulubiony");
  await pressAndExpect("Do ulubionych");
  await answer(3);
  await waitFor(() => expect(waiting).toHaveLength(4));
  isOnline = false;
  await answer(4);
  await waitFor(() => expect(heart).toHaveAccessibleName("Ulubiony: Przepis 1"));
});
