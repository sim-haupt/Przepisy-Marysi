import type { SearchSuggestions } from "@przepisy/shared";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createQueryClient } from "@/lib/device-session";
import { RecipeSearch } from "./recipe-search";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const id = (number: number) => `0198f1f4-0000-7000-8000-00000000000${number}`;
const APPLES: SearchSuggestions = {
  recipes: [
    { id: id(1), name: "Jabłecznik" },
    { id: id(2), name: "Jabłka pod kruszonką" },
  ],
  ingredients: ["Jabłka", "Sok jabłkowy"],
  tags: [{ id: id(3), name: "Jabłkowe" }],
};

const onSearch = vi.fn();
const onChooseTag = vi.fn();
/** The texts for which suggestions were asked, and whether each request was cancelled. */
let requests: { text: string; signal: AbortSignal }[];
let answer: () => Promise<Response>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  requests = [];
  answer = () => Promise.resolve(Response.json(APPLES));
  vi.stubGlobal("fetch", (address: string, { signal }: { signal: AbortSignal }) => {
    const text = new URL(address, "http://web.test").searchParams.get("text")!;
    requests.push({ text, signal });
    return answer();
  });
});
afterEach(() => void vi.useRealTimers());

/** In small steps, because React draws only after each of them. */
async function pause(ms = 300) {
  for (let passed = 0; passed < ms; passed += 10) {
    await act(() => vi.advanceTimersByTimeAsync(10));
  }
}
const field = () =>
  screen.getByRole("combobox", { name: "Szukaj przepisu lub składnika" });
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const press = (key: string) => fireEvent.keyDown(field(), { key });
const marked = () => {
  const active = field().getAttribute("aria-activedescendant");
  return active && document.getElementById(active)?.textContent;
};

function show(initial = "") {
  const queryClient = createQueryClient();
  const search = (value: string) => (
    <QueryClientProvider client={queryClient}>
      <RecipeSearch search={value} onSearch={onSearch} onChooseTag={onChooseTag} />
    </QueryClientProvider>
  );
  const { rerender } = render(search(initial));
  return (value: string) => rerender(search(value));
}

it("reports a search after a pause, and follows a change from outside", async () => {
  const change = show();
  type("ser");
  type("sern ");
  expect(onSearch).not.toHaveBeenCalled();
  await pause();
  expect(onSearch.mock.calls).toEqual([["sern"]]);

  // The answer to the first part arrives while more is typed.
  type("sernik");
  change("sern");
  expect(field()).toHaveValue("sernik");
  await pause();
  expect(onSearch).toHaveBeenLastCalledWith("sernik");
  change("sernik");

  change("");
  expect(field()).toHaveValue("");
  await pause();
  expect(onSearch).toHaveBeenCalledTimes(2);

  type("bigos");
  fireEvent.submit(screen.getByRole("search"));
  expect(onSearch).toHaveBeenLastCalledWith("bigos");
});

it("shows suggestions in groups", async () => {
  show();
  type("jab");
  await pause();
  const list = screen.getByRole("listbox", { name: "Podpowiedzi" });
  const names = (group: string) =>
    within(within(list).getByRole("group", { name: group }))
      .getAllByRole("option")
      .map((option) => option.textContent);
  expect(names("Przepisy")).toEqual(["Jabłecznik", "Jabłka pod kruszonką"]);
  expect(names("Składniki")).toEqual(["Jabłka", "Sok jabłkowy"]);
  expect(names("Tagi")).toEqual(["Jabłkowe"]);
  expect(field()).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("status")).toHaveTextContent("5 podpowiedzi");
});

it("waits for a pause, and cancels a request that is out of date", async () => {
  show();
  answer = () => new Promise(() => undefined);
  type("j");
  await pause(100);
  type("ja");
  await pause(200);
  expect(requests.map(({ text }) => text)).toEqual(["ja"]);
  type("jab");
  await pause(200);
  expect(requests.map(({ text }) => text)).toEqual(["ja", "jab"]);
  expect(requests.map(({ signal }) => signal.aborted)).toEqual([true, false]);
});

it("can be used with the arrow keys", async () => {
  show();
  type("jab");
  await pause();
  expect(marked()).toBeNull();
  press("ArrowDown");
  expect(marked()).toBe("Jabłecznik");
  expect(screen.getByRole("option", { selected: true })).toHaveTextContent("Jabłecznik");
  press("ArrowUp");
  expect(marked()).toBeNull();
  press("ArrowUp");
  expect(marked()).toBe("Jabłkowe");
  press("ArrowUp");
  press("Enter");
  expect(field()).toHaveValue("Sok jabłkowy");
  expect(onSearch).toHaveBeenLastCalledWith("Sok jabłkowy");
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

  type("jab");
  await pause();
  press("Escape");
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(field()).toHaveValue("jab");
  press("ArrowDown");
  expect(screen.getByRole("listbox")).toBeInTheDocument();
});

it("opens a recipe, and turns a tag into a filter", async () => {
  show();
  type("jab");
  await pause(250);
  fireEvent.click(screen.getByRole("option", { name: "Jabłecznik" }));
  // Before the pause of the list has passed, so that the way back finds the search.
  expect(onSearch).toHaveBeenLastCalledWith("jab");
  expect(push).toHaveBeenCalledWith(`/przepisy/${id(1)}`);

  type("jabł");
  await pause();
  fireEvent.click(screen.getByRole("option", { name: "Jabłkowe" }));
  expect(onChooseTag).toHaveBeenCalledWith(id(3));
  expect(field()).toHaveValue("");
});

it("keeps working without suggestions, and does not show those of another word", async () => {
  show();
  type("jab");
  await pause();
  answer = () => Promise.reject(new TypeError("offline"));
  type("s");
  await pause();
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(onSearch).toHaveBeenLastCalledWith("s");
});
