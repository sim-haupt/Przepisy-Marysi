/*
 * The user names categories freely, so an emoji is found by the beginning of a word. The first rule
 * that fits wins. The predefined categories come from the migration "seed_categories".
 */
const RULES: [RegExp, string][] = [
  [/śniadani/, "🍳"],
  [/zup|rosoł|barszcz/, "🥣"],
  [/pierog|pieróg|klusk|kopytk|uszk/, "🥟"],
  [/makaron|spaghetti/, "🍝"],
  [/naleśnik|plack/, "🥞"],
  [/ryb|śledzi/, "🐟"],
  [/wegeta|wegań|warzyw/, "🥦"],
  [/mięs|drób|drob|kurcza/, "🍗"],
  [/jednogarnk|gulasz/, "🍲"],
  [/sałat|surówk/, "🥗"],
  [/przekąsk/, "🥨"],
  [/kanapk|kolacj/, "🥪"],
  [/sos|dip/, "🥫"],
  [/ciast(?!ecz)|tort|sernik|wypiek/, "🍰"],
  [/ciastecz|ciastk|piernik/, "🍪"],
  [/deser|lody|słodycz/, "🍨"],
  [/pieczyw|chleb|buł/, "🍞"],
  [/przetwor|dżem|konfitur/, "🍒"],
  [/napoj|napój|kompot|koktajl|nalewk/, "🥤"],
  [/dodat/, "🥔"],
  [/główn|obiad/, "🍛"],
];

/** Only a decoration beside the name. Categories without a rule get a fork and a knife. */
export function categoryEmoji(name: string): string {
  const lower = name.toLocaleLowerCase("pl");
  return (
    RULES.find(([words]) =>
      new RegExp(`(?<!\\p{L})(?:${words.source})`, "u").test(lower),
    )?.[1] ?? "🍴"
  );
}

type CategoryEmojiProps = {
  /** The name of the category. Without it, the emoji stands for all categories. */
  name?: string;
  size?: "small" | "medium";
};

const SIZES = { small: "text-chip", medium: "text-card" };

/** Always hidden from screen readers, which would read its name before the category. */
export function CategoryEmoji({ name, size = "medium" }: CategoryEmojiProps) {
  return (
    <span aria-hidden className={`shrink-0 ${SIZES[size]} leading-none`}>
      {name === undefined ? "🍽️" : categoryEmoji(name)}
    </span>
  );
}
