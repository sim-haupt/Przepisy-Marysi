import { TRASH_DAYS } from "@przepisy/shared";
import type { BackedUpRecipe } from "./format";
import { PATHS } from "./format";

/*
 * The pages of a backup. They work without the app, without the internet and without scripts, on
 * any computer. Everything that the user has written goes through `escape`.
 */

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => ENTITIES[sign]!);

/** The file has no style sheet beside it, so that a page alone is readable as well. */
const STYLE = `
  body { margin: 0 auto; max-width: 46rem; padding: 1.5rem; color: #202b25; background: #fff;
    font: 1.25rem/1.6 system-ui, "Segoe UI", Arial, sans-serif; }
  h1 { font-size: 2.2rem; line-height: 1.2; margin: 1rem 0; }
  h2 { font-size: 1.5rem; margin: 2rem 0 0.5rem; }
  h3 { font-size: 1.25rem; margin: 1.25rem 0 0.25rem; }
  a { color: #315c48; }
  img { display: block; max-width: 100%; height: auto; margin: 0.5rem 0; border-radius: 0.75rem; }
  li { margin: 0.4rem 0; }
  .text { white-space: pre-line; overflow-wrap: anywhere; }
  .quiet { color: #4a574f; font-size: 1.1rem; }
  .note { padding: 0.75rem 1rem; border-radius: 0.75rem; background: #f8e3e1; }
  @media print { body { max-width: none; padding: 0; font-size: 12pt; } nav { display: none; } }
`;

const page = (title: string, body: string) => `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>${STYLE}</style>
</head>
<body>
${body}
</body>
</html>
`;

const DATE = new Intl.DateTimeFormat("pl-PL", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Warsaw",
});
const day = (date: string) => DATE.format(new Date(date));

const NO_NAME = "Przepis bez nazwy";
export const titleOf = ({ name }: { name: string | null }) => name ?? NO_NAME;

/** A photograph on a page. `view` is the smaller copy, and `file` what was uploaded. */
export type PagePhoto = { view: string | null; file: string | null };

const list = (tag: "ul" | "ol", lines: { text: string }[]) =>
  `<${tag}>\n${lines.map(({ text }) => `<li class="text">${escape(text)}</li>`).join("\n")}\n</${tag}>`;

/** One recipe. All its links are relative, from a folder below the first one. */
export function recipePage(
  recipe: BackedUpRecipe,
  { dish, originals }: { dish: PagePhoto | null; originals: PagePhoto[] },
): string {
  const title = titleOf(recipe);
  const picture = ({ view, file }: PagePhoto, name: string) => {
    if (!view && !file) return `<p class="quiet">${name}: brak pliku ze zdjęciem.</p>`;
    const image = `<img src="../${view ?? file}" alt="${escape(`${name}: ${title}`)}">`;
    if (!file) return image;
    return `${image}\n<p class="quiet"><a href="../${file}">${name}: otwórz oryginalny plik</a></p>`;
  };
  const section = (heading: string, content: string) =>
    content && `<h2>${heading}</h2>\n${content}`;
  const labels = (heading: string, names: string[]) =>
    names.length > 0 && `<p class="quiet">${heading}: ${escape(names.join(", "))}</p>`;

  const parts = [
    `<nav><a href="../${PATHS.index}">Wszystkie przepisy</a></nav>`,
    `<h1>${escape(title)}</h1>`,
    recipe.deletedAt &&
      `<p class="note">Ten przepis był w koszu. Usunięto go: ${day(recipe.deletedAt)}.</p>`,
    recipe.isFavourite && `<p class="quiet">Ulubiony przepis</p>`,
    labels("Kategorie", recipe.categories),
    labels("Tagi", recipe.tags),
    dish && picture(dish, "Zdjęcie potrawy"),
    section(
      "Składniki",
      recipe.ingredientGroups
        .map(
          ({ name, ingredients }) =>
            `${name ? `<h3>${escape(name)}</h3>\n` : ""}${list("ul", ingredients)}`,
        )
        .join("\n"),
    ),
    recipe.steps.length > 0 && section("Sposób przygotowania", list("ol", recipe.steps)),
    recipe.tips.length > 0 && section("Wskazówki", list("ul", recipe.tips)),
    recipe.personalNotes &&
      section("Moje notatki", `<p class="text">${escape(recipe.personalNotes)}</p>`),
    section(
      "Oryginalny przepis",
      originals
        .map((photo, index) =>
          picture(photo, originals.length > 1 ? `Strona ${index + 1}` : "Zdjęcie"),
        )
        .join("\n"),
    ),
    `<p class="quiet">Dodano: ${day(recipe.createdAt)}. Ostatnia zmiana: ${day(recipe.updatedAt)}.</p>`,
  ];
  return page(title, parts.filter(Boolean).join("\n"));
}

export type IndexEntry = { title: string; path: string };

export function indexPage(
  createdAt: string,
  recipes: IndexEntry[],
  trashed: IndexEntry[],
): string {
  const links = (entries: IndexEntry[]) =>
    `<ul>\n${entries
      .toSorted((a, b) => a.title.localeCompare(b.title, "pl"))
      .map(({ title, path }) => `<li><a href="${path}">${escape(title)}</a></li>`)
      .join("\n")}\n</ul>`;
  const parts = [
    "<h1>Przepisy Marysi</h1>",
    `<p class="quiet">Kopia z dnia ${day(createdAt)}. Liczba przepisów: ${recipes.length}.</p>`,
    recipes.length > 0 ? links(recipes) : "<p>W książce nie było przepisów.</p>",
    trashed.length > 0 && `<h2>Kosz</h2>\n${links(trashed)}`,
  ];
  return page("Przepisy Marysi", parts.filter(Boolean).join("\n"));
}

export const readme = (createdAt: string, missingPhotographs: number) =>
  `PRZEPISY MARYSI
Kopia zapasowa z dnia ${day(createdAt)}

JAK PRZECZYTAĆ PRZEPISY
Najpierw rozpakuj cały plik ZIP. Potem otwórz plik "${PATHS.index}".
Do czytania nie trzeba ani internetu, ani książki kucharskiej w telefonie.

CO JEST W ŚRODKU
przepisy                przepisy do czytania i drukowania
kosz                    przepisy, które były w koszu
zdjecia/oryginaly       zdjęcia oryginalnych przepisów, dokładnie takie, jak dodano
zdjecia/potrawy         zdjęcia potraw, dokładnie takie, jak dodano
zdjecia/do-ogladania    mniejsze zdjęcia, których używają przepisy do czytania
dane                    dane potrzebne do przywrócenia przepisów
${missingPhotographs > 0 ? `\nUWAGA\nLiczba zdjęć, których nie udało się dołączyć, bo ich plików już nie było: ${missingPhotographs}.\n` : ""}
JAK PRZYWRÓCIĆ PRZEPISY
W książce kucharskiej otwórz: Więcej, Kopia zapasowa, Przywróć przepisy z kopii.
Wybierz cały plik ZIP. Niczego w nim nie zmieniaj.
Przepisy z kosza wrócą do kosza i zostaną tam jeszcze ${TRASH_DAYS} dni.

Zachowaj ten plik w bezpiecznym miejscu, na przykład na komputerze i na pendrivie.
Są w nim wszystkie przepisy, notatki i zdjęcia, więc nie wysyłaj go obcym osobom.
`.replaceAll("\n", "\r\n");
