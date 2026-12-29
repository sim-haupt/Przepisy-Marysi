import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { Button, IconButton } from "./button";
import { FilterChip, TagChip } from "./chips";
import { RadioGroup, Switch } from "./choice";
import { ExpandableSection } from "./expandable-section";
import { FavouriteButton } from "./favourite-button";
import { SearchInput, TextInput } from "./field";
import { RecipeCard } from "./recipe-card";
import { RecipeImage } from "./recipe-image";
import { ToastProvider, useToast } from "./toast";

afterEach(() => vi.useRealTimers());

it("a button that is working keeps the focus and ignores presses", async () => {
  const onClick = vi.fn();
  const onSubmit = vi.fn();
  render(
    <form onSubmit={onSubmit}>
      <Button type="submit" pending onClick={onClick}>
        Zapisuję…
      </Button>
    </form>,
  );
  const button = screen.getByRole("button", { name: "Zapisuję…" });
  await userEvent.click(button);
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(onClick).not.toHaveBeenCalled();
  expect(onSubmit).not.toHaveBeenCalled();
});

it("an icon button always has a name", () => {
  render(
    <>
      <IconButton icon="edit" label="Popraw" />
      <IconButton icon="close" label="Wyczyść" labelHidden />
      <IconButton icon="delete" label="Usuń" about="Zupy" />
    </>,
  );
  expect(screen.getByRole("button", { name: "Popraw" })).toHaveTextContent("Popraw");
  expect(screen.getByRole("button", { name: "Wyczyść" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Usuń: Zupy" })).toHaveTextContent("Usuń");
});

it("a field connects its label, hint and error", () => {
  render(<TextInput label="Nazwa" hint="Na przykład: Sernik" error="Wpisz nazwę." />);
  const input = screen.getByRole("textbox", { name: "Nazwa" });
  expect(input).toBeInvalid();
  expect(input).toHaveAccessibleDescription("Na przykład: Sernik Wpisz nazwę.");
});

it("clearing a search returns to the field", async () => {
  function Search() {
    const [value, setValue] = useState("");
    return <SearchInput label="Szukaj" value={value} onChange={setValue} />;
  }
  render(<Search />);
  const input = screen.getByRole("searchbox", { name: "Szukaj" });
  await userEvent.type(input, "żurek");
  expect(input).toHaveValue("żurek");
  await userEvent.click(screen.getByRole("button", { name: "Wyczyść wyszukiwanie" }));
  expect(input).toHaveValue("");
  expect(input).toHaveFocus();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("choices report their state", async () => {
  const onChange = vi.fn();
  const onToggle = vi.fn();
  const onRemove = vi.fn();
  render(
    <>
      <RadioGroup
        legend="Kolejność"
        value={null}
        onChange={onChange}
        options={[{ value: "name", label: "Według nazwy", description: "Od A do Ż" }]}
      />
      <Switch label="Nie wygaszaj ekranu" />
      <FilterChip selected onToggle={onToggle}>
        Zupy
      </FilterChip>
      <TagChip onRemove={onRemove}>Wigilia</TagChip>
    </>,
  );
  expect(screen.getByRole("group", { name: "Kolejność" })).toBeInTheDocument();
  await userEvent.click(screen.getByText("Od A do Ż"));
  expect(onChange).toHaveBeenCalledWith("name");

  const toggle = screen.getByRole("switch", { name: "Nie wygaszaj ekranu" });
  await userEvent.click(toggle);
  expect(toggle).toBeChecked();

  await userEvent.click(screen.getByRole("button", { name: "Zupy", pressed: true }));
  expect(onToggle).toHaveBeenCalledOnce();
  await userEvent.click(screen.getByRole("button", { name: "Usuń tag Wigilia" }));
  expect(onRemove).toHaveBeenCalledOnce();
});

it("a section opens and closes", async () => {
  render(<ExpandableSection title="Wskazówki">Kwaśne jabłka</ExpandableSection>);
  const button = screen.getByRole("button", { name: "Wskazówki", expanded: false });
  expect(screen.getByText("Kwaśne jabłka")).not.toBeVisible();
  await userEvent.click(button);
  expect(button).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("Kwaśne jabłka")).toBeVisible();
});

it("a recipe card is one link named after the recipe, with a separate heart", async () => {
  const onToggle = vi.fn();
  const card = (isFavourite: boolean) => (
    <RecipeCard
      title="Sernik wiedeński"
      href="/x"
      categories={["Ciasta", "Desery"]}
      action={<FavouriteButton title="Sernik wiedeński" {...{ isFavourite, onToggle }} />}
    />
  );
  const { rerender } = render(card(false));
  expect(screen.getAllByRole("link")).toHaveLength(1);
  const link = screen.getByRole("link", { name: "Sernik wiedeński" });
  expect(screen.getByText("Ciasta")).toBeInTheDocument();
  expect(screen.getByText("Desery")).toBeInTheDocument();
  const heart = screen.getByRole("button", { name: "Do ulubionych: Sernik wiedeński" });
  expect(link).not.toContainElement(heart);
  await userEvent.click(heart);
  expect(onToggle).toHaveBeenCalledOnce();
  rerender(card(true));
  expect(heart).toHaveAccessibleName("Ulubiony: Sernik wiedeński");
});

it("a photograph that cannot be loaded gives way to the first letter", () => {
  render(<RecipeImage title="żurek" src="/brak.jpg" alt="Talerz żurku" />);
  fireEvent.error(screen.getByRole("img", { name: "Talerz żurku" }));
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.getByText("Ż")).toBeInTheDocument();
});

function ToastButtons() {
  const showToast = useToast();
  const onPress = () => showToast({ message: "Przepis przywrócony." });
  return (
    <>
      <button onClick={() => showToast({ message: "Zapisano." })}>zapisz</button>
      <button
        onClick={() =>
          showToast({ message: "W koszu.", action: { label: "Cofnij", onPress } })
        }
      >
        usuń
      </button>
    </>
  );
}

it("a toast leaves by itself, unless it offers an action", () => {
  vi.useFakeTimers();
  render(<ToastButtons />, { wrapper: ToastProvider });
  const status = screen.getByRole("status");

  fireEvent.click(screen.getByText("zapisz"));
  expect(status).toHaveTextContent("Zapisano.");
  act(() => void vi.advanceTimersByTime(10_000));
  expect(status).toBeEmptyDOMElement();

  fireEvent.click(screen.getByText("usuń"));
  act(() => void vi.advanceTimersByTime(600_000));
  expect(status).toHaveTextContent("W koszu.");
  fireEvent.click(screen.getByRole("button", { name: "Cofnij" }));
  expect(status).toHaveTextContent("Przepis przywrócony.");
});

it("a toast waits while it has the focus, and then gives the focus back", () => {
  vi.useFakeTimers();
  render(<ToastButtons />, { wrapper: ToastProvider });
  const trigger = screen.getByText("zapisz");
  act(() => trigger.focus());
  fireEvent.click(trigger);
  const close = screen.getByRole("button", { name: "Zamknij" });
  act(() => close.focus());
  act(() => void vi.advanceTimersByTime(60_000));
  expect(screen.getByRole("status")).toHaveTextContent("Zapisano.");
  fireEvent.click(close);
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(trigger).toHaveFocus();
});
