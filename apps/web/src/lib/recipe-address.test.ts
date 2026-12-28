import { renderHook, act } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { selectionAddress, useCollectionSelection } from "./recipe-address";
import { setRecipeOrder } from "./recipe-order";

let address = "/";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URL(address, "http://web.test").searchParams,
}));
beforeEach(() => localStorage.clear());

const id = (number: number) => `0198f1f4-0000-7000-8000-00000000000${number}`;

it("holds the search and every filter", () => {
  const selection = {
    search: "żurek & ser",
    categoryIds: [id(1), id(2)],
    tagIds: [id(3)],
    onlyFavourites: true,
    order: "newest" as const,
  };
  address = selectionAddress(selection);
  expect(renderHook(useCollectionSelection).result.current).toEqual(selection);
  expect(
    selectionAddress({ search: "", categoryIds: [], tagIds: [], onlyFavourites: false }),
  ).toBe("/");
});

it("ignores what it does not understand", () => {
  address = "/?kategoria=1&tag=x&ulubione=1&kolejnosc=nazwa";
  expect(renderHook(useCollectionSelection).result.current).toEqual({
    search: "",
    categoryIds: [],
    tagIds: [],
    onlyFavourites: false,
    order: "newest",
  });
});

it("remembers the order on the device", () => {
  address = "/";
  const { result } = renderHook(useCollectionSelection);
  act(() => setRecipeOrder("name-reversed"));
  expect(result.current.order).toBe("name-reversed");
  expect(localStorage.getItem("recipe-order")).toBe("name-reversed");
});
