import type { IconName } from "./icon";

/*
 * The user names categories freely, so a picture is found by the beginning of a word. The first rule
 * that fits wins. The predefined categories come from the migration "seed_categories".
 */
const RULES: [RegExp, IconName][] = [
  [/śniadani/, "category-breakfast"],
  [/zup|rosoł|barszcz/, "category-soup"],
  [/ryb|śledzi/, "category-fish"],
  [/wegeta|wegań|warzyw/, "category-vegetarian"],
  [/mięs|drób|drob|kurcza/, "category-meat"],
  [/jednogarnk|gulasz/, "category-pot"],
  [/sałat|surówk/, "category-salad"],
  [/przekąsk|kanapk|kolacj/, "category-snack"],
  [/sos|dip/, "category-sauce"],
  [/ciast(?!ecz)|tort|sernik|wypiek/, "category-cake"],
  [/ciastecz|ciastk|piernik/, "category-cookie"],
  [/deser|lody|słodycz/, "category-dessert"],
  [/pieczyw|chleb|buł/, "category-bread"],
  [/przetwor|dżem|konfitur/, "category-preserves"],
  [/napoj|napój|kompot|koktajl|nalewk/, "category-drink"],
];

/** Only a decoration beside the name. Categories without a rule get a fork and a knife. */
export function categoryIcon(name: string): IconName {
  const lower = name.toLocaleLowerCase("pl");
  return (
    RULES.find(([words]) =>
      new RegExp(`(?<!\\p{L})(?:${words.source})`, "u").test(lower),
    )?.[1] ?? "category-other"
  );
}
