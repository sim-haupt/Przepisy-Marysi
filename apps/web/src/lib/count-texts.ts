/* Polish has one form for 1, another for 2 to 4, and a third for the rest. */

const PLURAL = new Intl.PluralRules("pl");

type Forms = [one: string, few: string, many: string];

const formFor = (count: number, [one, few, many]: Forms): string => {
  const rule = PLURAL.select(count);
  return rule === "one" ? one : rule === "few" ? few : many;
};

/** "Brak przepisów", "1 przepis", "3 przepisy", "12 przepisów". */
export const recipeCountText = (count: number): string =>
  count === 0
    ? "Brak przepisów"
    : `${count} ${formFor(count, ["przepis", "przepisy", "przepisów"])}`;

const DAY_MS = 24 * 60 * 60_000;

/** How long a deleted recipe can still be brought back. */
export function timeLeftText(deleteAfter: string, now = Date.now()): string {
  const days = Math.ceil((Date.parse(deleteAfter) - now) / DAY_MS);
  if (days <= 1) return "Został ostatni dzień na przywrócenie";
  return `${formFor(days, ["Został", "Zostały", "Zostało"])} ${days} dni na przywrócenie`;
}

/** "około 340 MB", "około 1,2 GB". */
export function fileSizeText(bytes: number): string {
  const megabytes = bytes / 1024 ** 2;
  const [value, unit, digits] =
    megabytes >= 1000 ? [megabytes / 1024, "GB", 1] : [Math.max(1, megabytes), "MB", 0];
  const number = value.toLocaleString("pl-PL", { maximumFractionDigits: digits });
  return `około ${number} ${unit}`;
}

/** "28 grudnia 2026". */
export const dayText = (date: string): string =>
  new Date(date).toLocaleDateString("pl-PL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** "Brak zdjęć", "1 zdjęcie", "3 zdjęcia", "12 zdjęć". */
export const photoCountText = (count: number): string =>
  count === 0
    ? "Brak zdjęć"
    : `${count} ${formFor(count, ["zdjęcie", "zdjęcia", "zdjęć"])}`;

/** The genitive after "około": "1 minuty", "15 minut". */
export const minutesText = (minutes: number): string =>
  `${minutes} ${minutes === 1 ? "minuty" : "minut"}`;
