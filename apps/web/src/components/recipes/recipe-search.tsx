"use client";

import { useEffect, useState } from "react";
import { SearchInput } from "../ui/field";

const PAUSE_MS = 300;

type RecipeSearchProps = {
  /** The search that the list shows now. */
  search: string;
  onSearch: (search: string) => void;
};

/**
 * The search of the collection. It keeps what is being typed to itself and reports it after
 * a short pause. Suggestions belong here in a later phase: this component knows the text at
 * every moment, and `SearchInput` passes the attributes of a combobox on to its field.
 */
export function RecipeSearch({ search, onSearch }: RecipeSearchProps) {
  const [text, setText] = useState(search);
  const [reported, setReported] = useState(search);
  const [seen, setSeen] = useState(search);

  // Someone else changed the search, for example "Pokaż wszystkie przepisy".
  if (search !== seen) {
    setSeen(search);
    if (search !== reported) {
      setReported(search);
      setText(search);
    }
  }

  function report() {
    const next = text.trim();
    if (next === reported) return;
    setReported(next);
    onSearch(next);
  }

  useEffect(() => {
    const timer = setTimeout(report, PAUSE_MS);
    return () => clearTimeout(timer);
  });

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        report();
        // Puts the keyboard of a phone away, so that the results become visible.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }}
    >
      <SearchInput
        label="Szukaj przepisu lub składnika"
        labelHidden
        placeholder="Szukaj przepisu lub składnika…"
        maxLength={200}
        value={text}
        onChange={setText}
      />
    </form>
  );
}
