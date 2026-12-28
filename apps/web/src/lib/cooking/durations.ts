/*
 * Finds times such as "15–20 minut" or "1 godzinę i 20 minut" in the text of a step, so that a
 * timer can be offered. It is careful on purpose: a missing timer is a small loss, and a wrong one
 * can spoil a dish. Temperatures, amounts and times of day have no unit of time beside them and are
 * never found.
 */

export type Duration = {
  /** In seconds. Equal, unless the text names a range. */
  min: number;
  max: number;
};

const MINUTE = 60;
const HOUR = 3600;
/** Longer times belong in a calendar. */
const LONGEST = 24 * HOUR;

const NUMBER_WORDS: Record<string, number> = {};
for (const [value, words] of [
  [1, "jeden jedna jedną jedno jednej jednego"],
  [2, "dwa dwie dwóch dwu"],
  [3, "trzy trzech"],
  [4, "cztery czterech"],
  [5, "pięć pięciu"],
  [6, "sześć sześciu"],
  [7, "siedem siedmiu"],
  [8, "osiem ośmiu"],
  [9, "dziewięć dziewięciu"],
  [10, "dziesięć dziesięciu"],
  [11, "jedenaście jedenastu"],
  [12, "dwanaście dwunastu"],
  [13, "trzynaście trzynastu"],
  [14, "czternaście czternastu"],
  [15, "piętnaście piętnastu"],
  [16, "szesnaście szesnastu"],
  [17, "siedemnaście siedemnastu"],
  [18, "osiemnaście osiemnastu"],
  [19, "dziewiętnaście dziewiętnastu"],
  [20, "dwadzieścia dwudziestu"],
  [30, "trzydzieści trzydziestu"],
  [40, "czterdzieści czterdziestu"],
  [50, "pięćdziesiąt pięćdziesięciu"],
  [60, "sześćdziesiąt sześćdziesięciu"],
  [90, "dziewięćdziesiąt dziewięćdziesięciu"],
] as const) {
  for (const word of words.split(" ")) NUMBER_WORDS[word] = value;
}
const SIMPLE_WORDS = Object.keys(NUMBER_WORDS)
  .sort((a, b) => b.length - a.length)
  .join("|");

const FRACTIONS: Record<string, number> = {
  "½": 1 / 2,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
};

/* No letter, digit or part of a number may touch the match. */
const START = String.raw`(?<![\p{L}\d]|\d[.,:/])`;
const END = String.raw`(?![\p{L}\d])`;

const UNITS = {
  hours: String.raw`(?:godz(?:in(?:ach|ami|a|ę|y|ie|kę|ki)?)?|h)${END}\.?`,
  minutes: String.raw`(?:min(?:ut(?:ach|ami|a|ę|y|ek|kę|ki)?)?)${END}\.?`,
  seconds: String.raw`(?:sek(?:und(?:ach|ami|a|ę|y)?)?|s)${END}\.?`,
};
type Unit = keyof typeof UNITS;
const SECONDS: Record<Unit, number> = { hours: HOUR, minutes: MINUTE, seconds: 1 };
const ANY_UNIT = `(?:${UNITS.hours}|${UNITS.minutes}|${UNITS.seconds})`;

const NUMBER = [
  String.raw`\d+\s+\d/\d+`,
  String.raw`\d+\s*[½¼¾⅓⅔]`,
  String.raw`[½¼¾⅓⅔]`,
  String.raw`\d+/\d+`,
  String.raw`\d+(?:[.,:]\d+)?`,
  String.raw`(?:p[óo]łtorej|p[óo]łtora|p[óo]ł|ćwierć|trzy\s+czwarte)${END}`,
  String.raw`(?:${SIMPLE_WORDS})${END}(?:\s+(?:${SIMPLE_WORDS})${END})?(?:\s+i\s+pół${END})?`,
].join("|");

/* "1 godzinę i 20 minut", "1h20", "2 min 30 s", "godzinę i kwadrans", "kwadrans", "15 minut". */
const TIME = [
  String.raw`(?:(?:${NUMBER})\s*)?${UNITS.hours}\s*(?:i\s+|oraz\s+)?(?:${NUMBER})\s*${UNITS.minutes}(?!\s+(?:przed|wcześniej))`,
  String.raw`\d+\s?h\s?\d{2}${END}`,
  String.raw`(?:(?:${NUMBER})\s*)?${UNITS.hours}\s*i\s+(?:kwadrans|p[óo]ł(?=\s*(?:[.,;:!?)]|$)))${END}`,
  String.raw`(?:(?:${NUMBER})\s*)?${UNITS.minutes}\s*(?:i\s+)?(?:${NUMBER})\s*${UNITS.seconds}`,
  String.raw`(?:(?:dwa|trzy)\s+kwadranse|kwadrans(?:ie|a|em)?)${END}`,
  String.raw`(?:${NUMBER})\s*${ANY_UNIT}`,
  /* Without a number only in the forms that mean "one". */
  String.raw`(?:godzinę|godzinkę|minutę|minutkę|sekundę|(?<=(?<!minuta\s)po\s)(?:godzinie|minucie))${END}`,
  /* "pół godziny do godziny": a range can also end with one hour. */
  String.raw`(?<=\sdo\s)(?:godziny|minuty)${END}`,
].join("|");

const BETWEEN = String.raw`\s*(?:[-–—−]|do${END}|lub${END}|albo${END})\s*`;

const PATTERN = new RegExp(
  String.raw`${START}(?:(?<from>${TIME})${BETWEEN}(?<to>${TIME})|(?<low>${NUMBER})${BETWEEN}(?<high>${TIME})|(?<one>${TIME}))`,
  "giu",
);

/* "co 10 minut" repeats, "o 5 minut dłużej" is a difference, "raz na minutę" a speed. */
const NOT_AFTER = /(?:^|[^\p{L}])(?:co|o|(?:raz|razy|obrotów|obr\.?)\s+na|przed)\s+$/iu;
/* "godzinę przed podaniem" and "20 minut na każdy kilogram" say nothing about how long. */
const NOT_BEFORE =
  /^\s*(?:przed|wcześniej|temu|na\s+(?:każdy\s+|każde\s+|1\s+|jeden\s+)?(?:kg|kilogram|pół\s+kilograma))(?![\p{L}\d])/iu;

function readNumber(text: string): number {
  const value = text.trim().toLowerCase();
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(value);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = /^(\d+)\/(\d+)$/.exec(value);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  const sign = /^(\d*)\s*([½¼¾⅓⅔])$/.exec(value);
  if (sign) return Number(sign[1] || 0) + FRACTIONS[sign[2]!]!;
  const clock = /^(\d+)(?::(\d{2})|[.,](15|30|45))$/.exec(value);
  // Nobody means 1.3 hours by "1.30".
  if (clock) return Number(clock[1]) + Number(clock[2] ?? clock[3]) / 60;
  if (/^\d/.test(value)) return Number(value.replace(",", "."));
  if (/^p[óo]łtor/.test(value)) return 1.5;
  if (/^p[óo]ł$/.test(value)) return 0.5;
  if (value === "ćwierć") return 0.25;
  if (/^trzy\s+czwarte$/.test(value)) return 0.75;
  // "dwadzieścia pięć", "dwie i pół".
  return value
    .split(/\s+/)
    .reduce((sum, word) => sum + (word === "pół" ? 0.5 : (NUMBER_WORDS[word] ?? 0)), 0);
}

function unitOf(text: string): Unit {
  if (/^(?:godz|h)/i.test(text)) return "hours";
  return /^min/i.test(text) ? "minutes" : "seconds";
}

const PART = new RegExp(
  String.raw`(?:(?<number>${NUMBER})\s*)?(?:(?<unit>${ANY_UNIT})|(?<quarter>kwadrans\p{L}*))`,
  "giu",
);

/** Seconds of one time, such as "1 godz. 20 min". */
function readTime(text: string): number {
  const short = /^(\d+)\s?h\s?(\d{2})$/i.exec(text);
  if (short) return Number(short[1]) * HOUR + Number(short[2]) * MINUTE;
  let seconds = 0;
  for (const { groups } of text.matchAll(PART)) {
    const number = groups!.number ? readNumber(groups!.number) : 1;
    seconds += number * (groups!.quarter ? 15 * MINUTE : SECONDS[unitOf(groups!.unit!)]);
  }
  // "godzinę i pół"
  if (/godz\p{L}*\.?\s*i\s+p[óo]ł$/iu.test(text)) seconds += HOUR / 2;
  return Math.round(seconds);
}

/** The unit of "20 minut", which also belongs to the "15" of "15–20 minut". */
function firstUnit(text: string): Unit {
  const unit = [...text.matchAll(PART)].find(({ groups }) => groups!.unit);
  return unit ? unitOf(unit.groups!.unit!) : "minutes";
}

/** Every time in the text, in its order. The same one twice needs only one timer. */
export function findDurations(text: string): Duration[] {
  const found: Duration[] = [];
  for (const match of text.matchAll(PATTERN)) {
    if (NOT_AFTER.test(text.slice(0, match.index))) continue;
    if (NOT_BEFORE.test(text.slice(match.index + match[0].length))) continue;
    const { from, to, low, high, one } = match.groups!;
    let duration: Duration;
    if (one) duration = { min: readTime(one), max: readTime(one) };
    else if (from) duration = { min: readTime(from), max: readTime(to!) };
    else {
      const max = readTime(high!);
      duration = { min: Math.round(readNumber(low!) * SECONDS[firstUnit(high!)]), max };
    }
    // "20–15 minut" is a mistake of writing. "9–10 minut" from "9 do 10" is not.
    if (duration.min > duration.max) duration = { min: duration.max, max: duration.max };
    if (duration.min <= 0 || duration.max > LONGEST) continue;
    if (!found.some(({ min, max }) => min === duration.min && max === duration.max))
      found.push(duration);
  }
  return found;
}

const NICE_STEPS = [
  1,
  5,
  10,
  15,
  30,
  MINUTE,
  5 * MINUTE,
  10 * MINUTE,
  15 * MINUTE,
  30 * MINUTE,
  HOUR,
  2 * HOUR,
];
const MOST_CHOICES = 6;

/** What can be chosen from a range: both ends and even steps between them, at most six. */
export function choicesOf({ min, max }: Duration): number[] {
  if (min === max) return [min];
  const step =
    NICE_STEPS.find((step) => (max - min) / step <= MOST_CHOICES - 1) ?? max - min;
  const choices = [min];
  for (let value = (Math.floor(min / step) + 1) * step; value < max; value += step) {
    if (choices.length < MOST_CHOICES - 1) choices.push(value);
  }
  return [...choices, max];
}

/** "1 godz. 20 min", "45 s". */
export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / HOUR);
  const minutes = Math.floor((seconds % HOUR) / MINUTE);
  const rest = seconds % MINUTE;
  return [hours && `${hours} godz.`, minutes && `${minutes} min`, rest && `${rest} s`]
    .filter(Boolean)
    .join(" ");
}

/** "15–20 min", or "45 min – 1 godz." when the units differ. */
export function formatRange({ min, max }: Duration): string {
  if (min === max) return formatDuration(max);
  for (const [size, name] of [
    [HOUR, "godz."],
    [MINUTE, "min"],
    [1, "s"],
  ] as const) {
    if (min % size === 0 && max % size === 0 && (size === HOUR || max <= 90 * size))
      return `${min / size}–${max / size} ${name}`;
  }
  return `${formatDuration(min)} – ${formatDuration(max)}`;
}

/** What is left on the clock: "4:05", "1:20:00". */
export function formatClock(milliseconds: number): string {
  const total = Math.max(Math.ceil(milliseconds / 1000), 0);
  const two = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(total / HOUR);
  const minutes = Math.floor((total % HOUR) / MINUTE);
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(total % MINUTE)}`
    : `${minutes}:${two(total % MINUTE)}`;
}
