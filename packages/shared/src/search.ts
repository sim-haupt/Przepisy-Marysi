/*
 * How texts are compared in a search. Everything here gives the same result every time, on
 * the server and in the browser, and needs no connection, so that an offline search can use
 * it as well.
 *
 * PostgreSQL has the same rules, because its indexes need them: search_words() and
 * search_stems() in the migration "polish_search". A test compares both sides. Whoever
 * changes a rule here adds a migration that replaces the function and builds its indexes
 * again.
 */

/** Letters that stay whole when accents are taken off. */
const WHOLE_LETTERS: Record<string, string> = {
  ł: "l",
  đ: "d",
  ø: "o",
  ß: "ss",
  æ: "ae",
  œ: "oe",
};

/** The words of a text without capitals, accents and punctuation: "Żurek, 2 l" → zurek 2 l. */
export function searchWords(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[łđøßæœ]/g, (letter) => WHOLE_LETTERS[letter] ?? letter)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Takes the endings off Polish words, one rule after the other. Each word stands between
 * spaces. The result is not a real word. It only has to be the same for all forms of one
 * word, and should differ between words: "mąka", "mąki" and "mące" all become "mak".
 */
export const STEM_RULES: readonly (readonly [pattern: string, replacement: string])[] = [
  // "babcia" would become the same as "babka".
  [" babc(i|ia|ie|iu|io|iom|iami|iach)?(?= )", " babcin"],
  // sałacie → sałat(a), kapuście → kapust(a), cieście → ciest
  ["([a-z]{3})cie(?= )", "$1t"],
  // The endings of nouns and adjectives. At least three letters stay.
  [
    "([a-z]{3})i?(ego|emu|ymi|imi|ami|ych|ich|ach|ej|ym|im|em|om|ow|a|e|i|o|u|y)(?= )",
    "$1",
  ],
  // The "e" that comes and goes: jabłek → jabłk(o), cukier → cukr(u), marchew → marchw(i)
  ["([a-z][bcdfghjklmnpqrstvwxz])i?e([cklnrtw])(?= )", "$1$2"],
  // Consonants that change before an ending: cieście, liście, mące, wodzie, serze
  ["iest(?= )", "iast"],
  ["([a-z]{2})sc(?= )", "$1st"],
  ["([a-z]{2})c(?= )", "$1k"],
  ["([a-z]{2})dz(?= )", "$1d"],
  ["([a-z]{2})rz(?= )", "$1r"],
  // jaja, jaj → jajk(o)
  [" jaj(?= )", " jajk"],
];

const COMPILED_RULES = STEM_RULES.map(
  ([pattern, replacement]) => [new RegExp(pattern, "g"), replacement] as const,
);

/** The part that all forms of a word have in common. Expects a word of `searchWords`. */
export function searchStem(word: string): string {
  return COMPILED_RULES.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    ` ${word} `,
  ).trim();
}

/** Small words that say nothing about a recipe. "Bez" is not one: "bez cukru". */
const SMALL_WORDS = new Set("a i o u w z we ze na do od po pod dla oraz lub".split(" "));

const MAX_TERMS = 10;

/** The words of a search that a recipe has to contain. */
export function searchTerms(text: string): string[] {
  const words = [...new Set(searchWords(text))];
  const telling = words.filter((word) => !SMALL_WORDS.has(word));
  return (telling.length > 0 ? telling : words).slice(0, MAX_TERMS);
}

/** From this length on, a term is also found in the middle of a word. "Mak" is not "smak". */
export const MIN_INSIDE_LENGTH = 4;
/** From this length on, a stem also finds longer words: "śmietana" finds "śmietankowy". */
export const MIN_STEM_PREFIX_LENGTH = 5;

/** True if a text with these words contains the term, whole, in part or in another form. */
export function matchesTerm(words: string[], term: string): boolean {
  const stem = searchStem(term);
  return words.some((word) => {
    if (word.startsWith(term)) return true;
    if (term.length >= MIN_INSIDE_LENGTH && word.includes(term)) return true;
    const other = searchStem(word);
    return (
      other === stem || (stem.length >= MIN_STEM_PREFIX_LENGTH && other.startsWith(stem))
    );
  });
}

// --- Spelling ---------------------------------------------------------------

/** Letters that sound alike in Polish: "gołompki" and "gołąbki", "hżan" and "chrzan". */
function sound(word: string): string {
  return word
    .replace(/rz/g, "z")
    .replace(/ch/g, "h")
    .replace(/o[mn](?=[bcdfgkpstz])/g, "a")
    .replace(/e[mn](?=[bcdfgkpstz])/g, "e")
    .replace(/[wbdgzo]/g, (letter) => "fptksu"["wbdgzo".indexOf(letter)]!);
}

/** How many letters are missing, extra, wrong or swapped with their neighbour. */
export function spellingDistance(a: string, b: string): number {
  let beforeLast: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const isSame = a[i - 1] === b[j - 1];
      let cost = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (isSame ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cost = Math.min(cost, beforeLast[j - 2]! + 1);
      }
      row.push(cost);
    }
    beforeLast = last;
    last = row;
  }
  return last[b.length]!;
}

const allowedMistakes = (term: string) => (term.length < 4 ? 0 : term.length < 8 ? 1 : 2);

/** The mistakes between a term and a word, or null when they are different words. */
function mistakes(term: string, word: string): number | null {
  const allowed = allowedMistakes(term);
  const whole = spellingDistance(term, word);
  if (whole <= allowed) return whole;
  if (term.length >= 3 && sound(term) === sound(word)) return 1;
  // Another form of the word: "jabko" is closer to "jabłko" than to "jabłka".
  const stems = [searchStem(term), searchStem(word)] as const;
  if (stems[0].length >= 4 && spellingDistance(...stems) <= allowed)
    return allowed + 0.25;
  // The word may not be finished yet: "szarltk" on the way to "szarlotka".
  if (term.length < 5) return null;
  const beginnings = [-1, 0, 1].map((change) =>
    spellingDistance(term, word.slice(0, term.length + change)),
  );
  const begun = Math.min(...beginnings);
  return begun <= allowed ? begun + 0.5 : null;
}

const MAX_CORRECTIONS = 5;

/** The known words that a misspelled term most likely means, or none. */
export function correctTerm(term: string, knownWords: Iterable<string>): string[] {
  let fewest = Infinity;
  let closest: string[] = [];
  for (const word of new Set(knownWords)) {
    const count = mistakes(term, word);
    if (count === null || count > fewest) continue;
    if (count < fewest) closest = [];
    fewest = count;
    closest.push(word);
  }
  return closest.sort().slice(0, MAX_CORRECTIONS);
}
