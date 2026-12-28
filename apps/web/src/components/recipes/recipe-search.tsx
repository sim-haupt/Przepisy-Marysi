"use client";

import type { SearchSuggestions } from "@przepisy/shared";
import { useRouter } from "next/navigation";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import { useSearchSuggestions } from "@/lib/recipes";
import { useSettled } from "@/lib/use-settled";
import { Button } from "../ui/button";
import { SearchInput } from "../ui/field";
import { type Suggestion, SuggestionList, suggestionId } from "./suggestion-list";

const PAUSE_MS = 300;
/** Shorter than the pause of the list, because suggestions help while typing. */
const SUGGESTION_PAUSE_MS = 200;

const NO_SUGGESTIONS: SearchSuggestions = { recipes: [], ingredients: [], tags: [] };

const SEARCH_MARK = "#szukaj";
/** Opens the first page with the focus in its search. */
export const SEARCH_PATH = `/${SEARCH_MARK}`;

type RecipeSearchProps = {
  /** The search that the list shows now. */
  search: string;
  onSearch: (search: string) => void;
  /** A tag was chosen from the suggestions, in place of the text. */
  onChooseTag: (id: string) => void;
  /** The control on the left that opens the filters. */
  filters?: ReactNode;
};

/**
 * The search of the collection. It keeps what is being typed to itself and reports it after a
 * short pause. Suggestions open below the field while typing: a recipe opens its page, an
 * ingredient becomes the search, and a tag becomes a filter.
 */
export function RecipeSearch({
  search,
  onSearch,
  onChooseTag,
  filters,
}: RecipeSearchProps) {
  const router = useRouter();
  const [text, setText] = useState(search);
  const [reported, setReported] = useState(search);
  const [seen, setSeen] = useState(search);
  const [isOpen, setIsOpen] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (window.location.hash !== SEARCH_MARK) return;
    const { pathname, search } = window.location;
    window.history.replaceState(window.history.state, "", pathname + search);
    area.current?.querySelector("input")?.focus();
  }, []);

  // Someone else changed the search, for example "Wyczyść wyszukiwanie" below.
  if (search !== seen) {
    setSeen(search);
    if (search !== reported) {
      setReported(search);
      setText(search);
    }
  }

  function report(next = text.trim()) {
    if (next === reported) return;
    setReported(next);
    onSearch(next);
  }
  const reportAfterPause = useEffectEvent(() => report());
  useEffect(() => {
    const timer = setTimeout(reportAfterPause, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const typed = useSettled(text.trim(), SUGGESTION_PAUSE_MS);
  const { data = NO_SUGGESTIONS } = useSearchSuggestions(typed, { enabled: isOpen });
  const suggestions: Suggestion[] = [
    ...data.recipes.map((recipe) => ({ kind: "recipe" as const, ...recipe })),
    ...data.ingredients.map((name) => ({ kind: "ingredient" as const, id: name, name })),
    ...data.tags.map((tag) => ({ kind: "tag" as const, ...tag })),
  ];
  const isShown = isOpen && text.trim() !== "" && suggestions.length > 0;

  // New suggestions start without a marked one, so that Enter searches for the typed text.
  const [marked, setMarked] = useState<{ index: number; of: SearchSuggestions } | null>(
    null,
  );
  const active = isShown && marked?.of === data ? marked.index : -1;

  /** Puts the keyboard of a phone away, so that the results become visible. */
  function leaveField() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  function choose(suggestion: Suggestion) {
    setIsOpen(false);
    if (suggestion.kind === "recipe") {
      // The way back leads to what was typed.
      report();
      router.push(`/przepisy/${suggestion.id}`);
    } else if (suggestion.kind === "ingredient") {
      setText(suggestion.name);
      report(suggestion.name);
    } else {
      setText("");
      setReported("");
      onChooseTag(suggestion.id);
    }
  }

  function showResults() {
    setIsOpen(false);
    report();
    leaveField();
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && isShown) {
      event.preventDefault();
      setIsOpen(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!isShown) return setIsOpen(true);
      // One more place than suggestions: none is marked, and the field itself is active.
      const places = suggestions.length + 1;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setMarked({ index: ((active + 1 + step + places) % places) - 1, of: data });
    } else if (event.key === "Enter" && suggestions[active]) {
      event.preventDefault();
      choose(suggestions[active]);
    }
  }

  return (
    // This only notices that the focus has left. Nothing here is an action.
    // eslint-disable-next-line jsx-a11y-x/no-static-element-interactions
    <div
      ref={area}
      className="relative"
      onBlur={({ relatedTarget }) => {
        if (!area.current?.contains(relatedTarget)) setIsOpen(false);
      }}
    >
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          showResults();
        }}
      >
        <SearchInput
          label="Szukaj przepisu lub składnika"
          labelHidden
          placeholder="Szukaj przepisu lub składnika"
          leading={filters}
          submitLabel="Szukaj"
          maxLength={200}
          value={text}
          onChange={(value) => {
            setText(value);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isShown}
          aria-controls={isShown ? listId : undefined}
          aria-activedescendant={active >= 0 ? suggestionId(listId, active) : undefined}
        />
      </form>
      {isShown && (
        <div className="absolute inset-x-0 top-full z-20 mt-2 flex max-h-[min(36rem,50dvh)] flex-col overflow-hidden rounded-card surface-panel motion-safe:animate-appear">
          <SuggestionList
            id={listId}
            suggestions={suggestions}
            active={active}
            onChoose={(suggestion) => {
              choose(suggestion);
              leaveField();
            }}
          />
          <div className="flex justify-center border-t border-divider px-2 py-1">
            <Button variant="text" fullWidth onClick={showResults}>
              Pokaż wyniki
            </Button>
          </div>
        </div>
      )}
      <p role="status" className="sr-only">
        {isShown &&
          `${suggestions.length} ${suggestions.length === 1 ? "podpowiedź" : "podpowiedzi"}. Wybierz strzałkami.`}
      </p>
    </div>
  );
}
