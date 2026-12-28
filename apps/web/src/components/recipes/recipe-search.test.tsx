import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RecipeSearch } from "./recipe-search";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const pause = () => act(() => void vi.advanceTimersByTime(300));

it("reports a search after a pause, and follows a change from outside", () => {
  const onSearch = vi.fn();
  const search = (value: string) => <RecipeSearch search={value} onSearch={onSearch} />;
  const { rerender } = render(search(""));
  const field = screen.getByRole("searchbox", { name: "Szukaj przepisu lub składnika" });
  const type = (value: string) => fireEvent.change(field, { target: { value } });

  type("ser");
  type("sern ");
  expect(onSearch).not.toHaveBeenCalled();
  pause();
  expect(onSearch.mock.calls).toEqual([["sern"]]);

  // The answer to the first part arrives while more is typed.
  type("sernik");
  rerender(search("sern"));
  expect(field).toHaveValue("sernik");
  pause();
  expect(onSearch).toHaveBeenLastCalledWith("sernik");
  rerender(search("sernik"));

  rerender(search(""));
  expect(field).toHaveValue("");
  pause();
  expect(onSearch).toHaveBeenCalledTimes(2);

  type("bigos");
  fireEvent.submit(screen.getByRole("search"));
  expect(onSearch).toHaveBeenLastCalledWith("bigos");
});
