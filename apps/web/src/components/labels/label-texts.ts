import type { LabelKind } from "@/lib/labels";

/** Polish has different endings for "kategoria" and "tag", so each has its own sentences. */
export const LABEL_TEXTS: Record<
  LabelKind,
  {
    heading: string;
    intro: string;
    loading: string;
    loadingFailed: string;
    empty: { title: string; text: string };
    newLabel: string;
    add: string;
    rename: string;
    field: string;
    hint: string;
    nameMissing: string;
    nameTaken: (name: string) => string;
    added: (name: string) => string;
    renamed: string;
    question: (name: string) => string;
    remove: string;
    keep: string;
    removed: (name: string) => string;
  }
> = {
  category: {
    heading: "Kategorie",
    intro: "Dotknij kategorii, aby zobaczyć jej przepisy.",
    loading: "Wczytuję kategorie…",
    loadingFailed: "Nie udało się wczytać kategorii.",
    empty: {
      title: "Nie masz jeszcze kategorii.",
      text: "Dodaj pierwszą, na przykład: Zupy albo Ciasta.",
    },
    newLabel: "Nowa kategoria",
    add: "Dodaj kategorię",
    rename: "Zmień nazwę kategorii",
    field: "Nazwa kategorii",
    hint: "Na przykład: Na święta",
    nameMissing: "Wpisz nazwę kategorii.",
    nameTaken: (name) => `Masz już kategorię „${name}”. Wpisz inną nazwę.`,
    added: (name) => `Kategoria „${name}” została dodana.`,
    renamed: "Nazwa kategorii została zmieniona.",
    question: (name) => `Usunąć kategorię „${name}”?`,
    remove: "Usuń kategorię",
    keep: "Zostaw kategorię",
    removed: (name) => `Kategoria „${name}” została usunięta.`,
  },
  tag: {
    heading: "Tagi",
    intro: "Tagi to Twoje własne dopiski do przepisów, na przykład: Wigilia.",
    loading: "Wczytuję tagi…",
    loadingFailed: "Nie udało się wczytać tagów.",
    empty: {
      title: "Nie masz jeszcze tagów.",
      text: "Dodaj pierwszy tutaj albo podczas pisania przepisu.",
    },
    newLabel: "Nowy tag",
    add: "Dodaj tag",
    rename: "Zmień nazwę tagu",
    field: "Nazwa tagu",
    hint: "Na przykład: Wigilia albo Od babci",
    nameMissing: "Wpisz nazwę tagu.",
    nameTaken: (name) => `Masz już tag „${name}”. Wpisz inną nazwę.`,
    added: (name) => `Tag „${name}” został dodany.`,
    renamed: "Nazwa tagu została zmieniona.",
    question: (name) => `Usunąć tag „${name}”?`,
    remove: "Usuń tag",
    keep: "Zostaw tag",
    removed: (name) => `Tag „${name}” został usunięty.`,
  },
};

const PLURAL = new Intl.PluralRules("pl");

/** "Brak przepisów", "1 przepis", "3 przepisy", "12 przepisów". */
export function recipeCountText(count: number): string {
  if (count === 0) return "Brak przepisów";
  const form = PLURAL.select(count);
  const noun = form === "one" ? "przepis" : form === "few" ? "przepisy" : "przepisów";
  return `${count} ${noun}`;
}
