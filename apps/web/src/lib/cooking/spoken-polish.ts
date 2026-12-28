/*
 * Turns the text of a recipe into words that a Polish voice can read naturally: "1/2 łyż. soli" is
 * read as "pół łyżki soli". Only the sound changes. What is on the screen stays as it was written.
 */

type Gender = "m" | "f";
/** "jeden gram", "dwa gramy", "pięć gramów", "pół grama". */
type Forms = { one: string; few: string; many: string; part: string; gender: Gender };

const noun = (
  gender: Gender,
  one: string,
  few: string,
  many: string,
  part = few,
): Forms => ({ gender, one, few, many, part });

const GRAM = noun("m", "gram", "gramy", "gramów", "grama");
const SPOON = noun("f", "łyżka", "łyżki", "łyżek");
const TEASPOON = noun("f", "łyżeczka", "łyżeczki", "łyżeczek");
const GLASS = noun("f", "szklanka", "szklanki", "szklanek");
const PIECE = noun("f", "sztuka", "sztuki", "sztuk");
const PACK = noun("m", "opakowanie", "opakowania", "opakowań", "opakowania");
const HOUR = noun("f", "godzina", "godziny", "godzin");
const MINUTE = noun("f", "minuta", "minuty", "minut");
const SECOND = noun("f", "sekunda", "sekundy", "sekund");
const PERCENT = noun("m", "procent", "procent", "procent", "procent");

/** The abbreviations after a number, in lower case and without a full stop. */
const UNITS: Record<string, Forms> = {
  g: GRAM,
  gr: GRAM,
  dag: noun("m", "dekagram", "dekagramy", "dekagramów", "dekagrama"),
  dkg: noun("m", "dekagram", "dekagramy", "dekagramów", "dekagrama"),
  kg: noun("m", "kilogram", "kilogramy", "kilogramów", "kilograma"),
  mg: noun("m", "miligram", "miligramy", "miligramów", "miligrama"),
  l: noun("m", "litr", "litry", "litrów", "litra"),
  ml: noun("m", "mililitr", "mililitry", "mililitrów", "mililitra"),
  cl: noun("m", "centylitr", "centylitry", "centylitrów", "centylitra"),
  dl: noun("m", "decylitr", "decylitry", "decylitrów", "decylitra"),
  cm: noun("m", "centymetr", "centymetry", "centymetrów", "centymetra"),
  mm: noun("m", "milimetr", "milimetry", "milimetrów", "milimetra"),
  łyż: SPOON,
  łyżecz: TEASPOON,
  szkl: GLASS,
  szt: PIECE,
  op: PACK,
  opak: PACK,
  h: HOUR,
  godz: HOUR,
  min: MINUTE,
  sek: SECOND,
  s: SECOND,
  "%": PERCENT,
};

const FRACTION_SIGNS: Record<string, string> = {
  "½": "1/2",
  "¼": "1/4",
  "¾": "3/4",
  "⅓": "1/3",
  "⅔": "2/3",
};

const FRACTION_WORDS: Record<string, string> = {
  "1/2": "pół",
  "1/4": "ćwierć",
  "3/4": "trzy czwarte",
  "1/3": "jedna trzecia",
  "2/3": "dwie trzecie",
  "1/8": "jedna ósma",
};

/** Other words that follow a number and are not masculine. Without them, "2 cebule" is "dwa cebule". */
const FEMININE =
  /^(?:cebul|marchew|pietruszk|cytryn|pomarańcz|papryk|cukini|kostk|szczypt|garś|paczk|torebk|puszk|kromk|bułk|gałązk|główk|lask|krop|porcj|foremk|blach|pieczark|śliwk|gruszk|truskawk|limonk|brzoskwini|papryczk|parówk|kiełbas|ryb|warstw|części|część|minut|godzin|sekund|łyżk|łyżek|łyżecz|szklan)/iu;
const NEUTER =
  /^(?:jajk|jabłk|żółtk|białk|udk|skrzydełk|ziark|ziarenk|opakowani|ciast|awokad)/iu;

function formFor(amount: string, forms: Forms, isObject = false): string {
  if (!/^\d+$/.test(amount)) return forms.part;
  const value = Number(amount);
  // "przez jedną godzinę"
  if (value === 1) return isObject ? forms.one.replace(/a$/, "ę") : forms.one;
  const last = value % 10;
  const lastTwo = value % 100;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)
    ? forms.few
    : forms.many;
}

/** The voice reads whole numbers itself. It only has to be helped where words have a gender. */
function sayAmount(
  amount: string,
  gender: Gender | "n" | undefined,
  /** The word after the number, whose ending shows the case. */
  word = "",
): string {
  const mixed = /^(?:(\d+)\s+)?(\d+\/\d+)$/.exec(amount);
  const isHalf = mixed ? mixed[2] === "1/2" : /[.,]50?$/.test(amount);
  const whole = mixed ? mixed[1] : /^\d+/.exec(amount)![0];
  if (isHalf) {
    if (!whole || whole === "0") return "pół";
    if (whole === "1") return gender === "f" ? "półtorej" : "półtora";
    return `${sayAmount(whole, gender)} i pół`;
  }
  if (mixed) {
    const words = FRACTION_WORDS[mixed[2]!];
    if (!words) return amount.replace("/", " na ");
    return whole ? `${sayAmount(whole, gender)} i ${words}` : words;
  }
  if (amount === "1" && gender === "f")
    return word.endsWith("ę") ? "jedną" : /[iy]$/.test(word) ? "jednej" : "jedna";
  if (amount === "1" && gender === "n") return "jedno";
  if (amount === "2" && gender === "f")
    return /[^aeiouyąęó]$/.test(word) ? "dwóch" : "dwie";
  return amount;
}

/** "dwie, 3 łyżki", but "15 do 20 minut". */
function sayFrom(from: string | undefined, to: string, gender?: Gender | "n"): string {
  if (!from) return "";
  const isNext = Number(to) - Number(from) === 1 && Number(to) <= 10;
  return `${sayAmount(from, gender)}${isNext ? ", " : " do "}`;
}

const AMOUNT = String.raw`\d+\s+\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?`;
const START = String.raw`(?<![\p{L}\d]|\d[.,:/])`;
const END = String.raw`(?![\p{L}\d])`;
const DASH = String.raw`\s*[-–—−]\s*`;

const TEMPERATURE = new RegExp(
  String.raw`${START}(?:(\d+)${DASH})?(\d+)\s*(?:(?:°|º|˚)\s*(?:C${END})?|(?:st\.|stopni(?:e|ach)?|stopień|st(?=\s*C${END}))\s*C${END}|st\.(?!\s*\p{Ll}))`,
  "gu",
);
const units = Object.keys(UNITS)
  .sort((a, b) => b.length - a.length)
  .join("|");
/* A full stop belongs to the abbreviation, unless the sentence ends there. */
const WITH_UNIT = new RegExp(
  String.raw`${START}(?:(${AMOUNT})${DASH})?(${AMOUNT})\s*(${units})${END}(\.)?`,
  "giu",
);
const WITH_NOUN = new RegExp(
  String.raw`${START}(?:(${AMOUNT})${DASH})?(${AMOUNT})(\s+)(\p{L}+)`,
  "gu",
);
const TIMES = new RegExp(String.raw`(?<=\d)\s*[x×]\s*(?=\d)`, "giu");

/** The end of the text, a new line, or a capital letter. */
const endsSentence = (rest: string) => /^\s*(?:$|\n|\s\p{Lu})/u.test(rest);

const ABBREVIATIONS: [RegExp, string][] = [
  [/(?<![\p{L}\d])w\s+temp\./giu, "w temperaturze"],
  [/(?<![\p{L}\d])(do|o)\s+temp\./giu, "$1 temperatury"],
  [/(?<![\p{L}\d])temp\./giu, "temperatura"],
  [/(?<![\p{L}\d])ok\.\s*(?=\S)/giu, "około "],
  [/(?<![\p{L}\d])np\.\s*(?=\S)/giu, "na przykład "],
  [/(?<![\p{L}\d])m\.\s?in\.\s*(?=\S)/giu, "między innymi "],
  [/(?<![\p{L}\d])tzw\.\s*(?=\S)/giu, "tak zwany "],
  [/(?<![\p{L}\d])tj\.\s*(?=\S)/giu, "to jest "],
  [/(?<![\p{L}\d])ew\.\s*(?=\S)/giu, "ewentualnie "],
  [/(?<![\p{L}\d])wg(?![\p{L}\d])\.?/giu, "według"],
  [/(?<![\p{L}\d])itd\./giu, "i tak dalej."],
  [/(?<![\p{L}\d])itp\./giu, "i tym podobne."],
  // Without a number before them, for example "pół szkl. mleka".
  [/(?<=(?:pół|ćwierć|czwarte)\s)szkl\./giu, "szklanki"],
  [/(?<=(?:pół|ćwierć|czwarte)\s)łyż\./giu, "łyżki"],
  [/(?<=(?:pół|ćwierć|czwarte)\s)łyżecz\./giu, "łyżeczki"],
  [/(?<=(?:pół|ćwierć)\s)kg(?![\p{L}\d])/giu, "kilograma"],
  [/(?<=(?:pół|ćwierć)\s)l(?![\p{L}\d])/gu, "litra"],
  [/(?<![\p{L}\d])kg(?![\p{L}\d])/gu, "kilogram"],
];

export function toSpokenPolish(text: string): string {
  let spoken = text
    .replace(/\u00a0|\u202f/g, " ")
    .replace(
      /(\d)?\s*([½¼¾⅓⅔])/g,
      (_, whole: string | undefined, sign: string) =>
        `${whole ? `${whole} ` : ""}${FRACTION_SIGNS[sign]}`,
    );

  spoken = spoken.replace(
    TEMPERATURE,
    (match, from: string | undefined, to: string, offset: number) => {
      const degrees = noun("m", "stopień", "stopnie", "stopni");
      const isCelsius = /C$/.test(match);
      const ends =
        /st\.$/.test(match) && endsSentence(spoken.slice(offset + match.length));
      return `${sayFrom(from, to)}${to} ${formFor(to, degrees)}${isCelsius ? " Celsjusza" : ""}${ends ? "." : ""}`;
    },
  );
  spoken = spoken
    .replace(TIMES, " na ")
    .replace(
      WITH_UNIT,
      (
        match,
        from: string | undefined,
        to: string,
        unit: string,
        dot: string,
        offset: number,
      ) => {
        const forms = UNITS[unit.toLowerCase()]!;
        // "4 L" is the same as "4 l", but "2 G" or "3 S" are something else.
        if (/^[A-Z]$/.test(unit) && unit !== "L") return match;
        const ends = dot && endsSentence(spoken.slice(offset + match.length));
        const start = sayFrom(from, to, forms.gender);
        // Inside a sentence it is nearly always the object: "dodaj jedną łyżkę".
        const isObject = /(?:\p{L}|ok\.)\s*$/iu.test(spoken.slice(0, offset));
        const word = formFor(to, forms, isObject);
        const amount = sayAmount(to, forms.gender, to === "1" ? word : "");
        return `${start}${amount} ${word}${ends ? "." : ""}`;
      },
    );
  spoken = spoken.replace(
    WITH_NOUN,
    (_, from: string | undefined, to: string, space: string, word: string) => {
      const gender = FEMININE.test(word) ? "f" : NEUTER.test(word) ? "n" : undefined;
      return `${sayFrom(from, to, gender)}${sayAmount(to, gender, word)}${space}${word}`;
    },
  );
  // What is left: fractions and ranges without anything that is counted.
  spoken = spoken
    .replace(/(?<![\d/])(?:(\d+)\s+)?(\d+\/\d+)(?![\d/])/g, (match) =>
      sayAmount(match, undefined),
    )
    .replace(/(?<=\d)\s*[-–—−]\s*(?=\d)/g, " do ");
  for (const [abbreviation, words] of ABBREVIATIONS)
    spoken = spoken.replace(abbreviation, words);
  return spoken.trim();
}

/** Chrome falls silent in the middle of a long text, so it gets short ones. */
const LONGEST = 180;

/** Splits a text into sentences, and long ones at a comma or a space. */
export function toPhrases(text: string): string[] {
  return toSpokenPolish(text)
    .split(/(?<=[.!?…;:])\s+(?=[\p{Lu}\d„"(–-])|\n+/u)
    .flatMap((sentence) => {
      const phrases: string[] = [];
      let rest = sentence.trim();
      while (rest.length > LONGEST) {
        const start = rest.slice(0, LONGEST);
        const comma = start.lastIndexOf(", ") + 1;
        const cut = comma > LONGEST / 3 ? comma : start.lastIndexOf(" ");
        if (cut <= 0) break;
        phrases.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      return [...phrases, rest];
    })
    .filter((phrase) => /[\p{L}\d]/u.test(phrase));
}
