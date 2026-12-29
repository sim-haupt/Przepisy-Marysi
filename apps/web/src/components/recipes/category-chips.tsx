"use client";

import { type FocusEvent, useEffect, useRef, useState } from "react";
import { useCategories } from "@/lib/labels";
import { RoundButton } from "../ui/button";
import { CategoryEmoji } from "../ui/category-emoji";
import { TabChip } from "../ui/chips";
import { Icon } from "../ui/icon";

type CategoryChipsProps = { selected: string[]; onChange: (ids: string[]) => void };

/**
 * All categories in one row above the recipes. A press shows only this one. The panel with the
 * filters can combine several.
 */
export function CategoryChips({ selected, onChange }: CategoryChipsProps) {
  const { data } = useCategories();
  const row = useRef<HTMLUListElement>(null);
  const [place, setPlace] = useState({ isScrollable: false, isAtEnd: false });

  // A category without recipes would only lead to an empty list.
  const categories = data?.filter(
    ({ id, recipeCount }) => recipeCount > 0 || selected.includes(id),
  );

  function look() {
    const element = row.current;
    if (!element) return;
    const hidden = element.scrollWidth - element.clientWidth;
    // At the end, only the empty space after the last chip can still be hidden.
    const space = parseFloat(getComputedStyle(element).paddingRight) || 0;
    const next = {
      isScrollable: hidden > 1,
      isAtEnd: element.scrollLeft >= hidden - space - 1,
    };
    setPlace((place) =>
      place.isScrollable === next.isScrollable && place.isAtEnd === next.isAtEnd
        ? place
        : next,
    );
  }

  const count = categories?.length;
  useEffect(() => {
    if (!row.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(look);
    observer.observe(row.current);
    // The chips can grow with the text while the row stays as wide as it is.
    for (const chip of row.current.children) observer.observe(chip);
    return () => observer.disconnect();
  }, [count]);

  // The chosen one is in view, also when the address or the filters have chosen it.
  const first = selected[0];
  useEffect(() => {
    const element = row.current;
    const chip = element?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!element || !chip) return;
    const { left, right } = chip.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    if (left < box.left || right > box.right) {
      element.scrollLeft += left - box.left - box.width / 3;
    }
  }, [first, count]);

  if (!categories || categories.length === 0) {
    // Keeps the place, so that the list below does not jump.
    return data ? null : <div aria-hidden className="h-12" />;
  }

  /** A browser leaves a chip where it is when its edge can be seen already. */
  function showFocused({ target }: FocusEvent<HTMLElement>) {
    if (target.matches(":focus-visible")) {
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  function showMore() {
    const element = row.current!;
    const left = place.isAtEnd ? 0 : element.scrollLeft + element.clientWidth * 0.8;
    element.scrollTo({ left });
  }

  const fade = place.isScrollable
    ? "mask-[linear-gradient(to_right,black_calc(100%-1.5rem),transparent)]"
    : "";
  return (
    <div className="flex items-center gap-1.5">
      {/* The list itself does nothing. It only hears which of its buttons has the focus. */}
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions */}
      <ul
        ref={row}
        aria-label="Kategorie"
        onScroll={look}
        onFocus={showFocused}
        // The space at the edges is for the shadows, which the row would cut off.
        className={`-my-3 -ml-1 flex min-w-0 scroll-px-6 scrollbar-none gap-2.5 overflow-x-auto overscroll-x-contain scroll-smooth py-3 pl-1 ${place.isScrollable ? "grow pr-6" : ""} ${place.isAtEnd ? "" : fade}`}
      >
        <li className="shrink-0">
          <TabChip
            picture={<Icon name="category" />}
            selected={selected.length === 0}
            onToggle={() => onChange([])}
          >
            Wszystkie
          </TabChip>
        </li>
        {categories.map(({ id, name }) => {
          const isOnly = selected.length === 1 && selected[0] === id;
          return (
            <li key={id} className="shrink-0">
              <TabChip
                picture={<CategoryEmoji name={name} />}
                selected={selected.includes(id)}
                onToggle={() => onChange(isOnly ? [] : [id])}
              >
                {name}
              </TabChip>
            </li>
          );
        })}
      </ul>
      {place.isScrollable && (
        <RoundButton
          label={place.isAtEnd ? "Pokaż pierwsze kategorie" : "Pokaż kolejne kategorie"}
          onClick={showMore}
        >
          <Icon name={place.isAtEnd ? "previous" : "open"} />
        </RoundButton>
      )}
    </div>
  );
}
