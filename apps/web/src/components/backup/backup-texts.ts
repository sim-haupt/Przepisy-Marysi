import type { BackupProblem, BackupRefusal } from "@przepisy/shared";

/** Why a file cannot be used. The page adds that nothing in the cookbook has changed. */
export const REFUSALS: Record<BackupRefusal, string> = {
  "not-a-backup":
    "To nie jest kopia przepisów z tej książki. Wybierz plik ZIP, który pobrano tutaj.",
  damaged:
    "Ten plik jest uszkodzony albo niecały. Spróbuj z innym plikiem lub skopiuj go jeszcze raz.",
  "newer-version":
    "Ten plik pochodzi z nowszej wersji książki. Odśwież stronę i spróbuj ponownie.",
  "invalid-manifest":
    "Opis zawartości tego pliku jest nieprawidłowy, więc nie można mu zaufać. Wybierz inną kopię.",
  unsafe:
    "Ten plik zawiera coś, co mogłoby być niebezpieczne. Wybierz kopię pobraną prosto z książki.",
  "unexpected-file":
    "W tym pliku jest coś, czego nie ma w kopii przepisów. Wybierz kopię, której nikt nie zmieniał.",
  "too-large": "Ten plik jest za duży, aby go sprawdzić. Wybierz inną kopię.",
  interrupted: "Nie udało się sprawdzić pliku do końca. Spróbuj ponownie za chwilę.",
};

/** In the order in which they matter. */
const PROBLEMS: Record<BackupProblem["kind"], string> = {
  "recipe-damaged": "Tych przepisów nie da się odczytać z pliku:",
  "photo-damaged": "W tych przepisach zdjęcie w pliku jest uszkodzone:",
  "photo-missing": "W tych przepisach brakuje zdjęcia w pliku:",
  "photo-not-in-backup":
    "W tych przepisach zdjęcia brakowało już podczas robienia kopii:",
  "labels-damaged":
    "Nie da się odczytać listy kategorii i tagów. Kategorie i tagi przepisów wrócą razem z nimi.",
};

/** One group for each kind of problem, with every recipe once. */
export function groupProblems(
  problems: BackupProblem[],
): { kind: BackupProblem["kind"]; text: string; recipes: string[] }[] {
  return (Object.keys(PROBLEMS) as BackupProblem["kind"][]).flatMap((kind) => {
    const ofKind = problems.filter((problem) => problem.kind === kind);
    if (ofKind.length === 0) return [];
    const names = ofKind.flatMap(({ recipe }) =>
      recipe === null ? [] : recipe || "Przepis bez nazwy",
    );
    return { kind, text: PROBLEMS[kind], recipes: [...new Set(names)] };
  });
}
