/*
 * Finds the amount inside the natural text of an ingredient, only to print it bolder. The text itself
 * is never changed: the three parts together are always exactly what was written. When it is not
 * clear, nothing is marked.
 */

const UNIT =
  "(?:kg|dag|dkg|deko|g|gr|gram(?:y|ów)?|kilo|kilogram(?:y|ów)?|ml|cl|dl|l|litr(?:a|y|ów)?|" +
  "szkl|szklan(?:ka|kę|ki|ek)|łyż(?:ka|kę|ki|ek)|łyżecz(?:ka|kę|ki|ek)|szt|sztuk(?:a|ę|i)?|" +
  "opak|opakowa(?:nie|nia|ń)|kost(?:ka|kę|ki|ek)|toreb(?:ka|kę|ki|ek)|pusz(?:ka|kę|ki|ek)|" +
  "słoi(?:k|ka|ki|ków)|słoicz(?:ek|ka|ki|ków)|butel(?:ka|kę|ki|ek)|pęcz(?:ek|ka|ki|ków)|" +
  "ząb(?:ek|ka|ki|ków)|ząbk(?:i|a|ów)|główk(?:a|ę|i)|główek|gałąz(?:ka|kę|ki|ek)|" +
  "liś(?:ć|cie|ci)|list(?:ek|ka|ki|ków)|plast(?:er|ra|ry|rów)|kawał(?:ek|ka|ki|ków)|" +
  "krop(?:la|lę|le|li)|szczypt(?:a|ę|y)|garś(?:ć|cie|ci)|kieliszek|kieliszk(?:i|a|ów))";
/** A whole word, with the dot of an abbreviation. */
const END = "(?![\\p{L}\\d])\\.?";
const SIZE = "(?:(?:du|ma|śred|pła|czuba|kopia|peł|stoło|dob)\\p{L}+\\s+)";

const NUMBER =
  "(?:\\d+\\s*[½¼¾⅓⅔⅛]|[½¼¾⅓⅔⅛]|\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?)";
const AMOUNT = `${NUMBER}(?:\\s*(?:[-–—x×]|do)\\s*${NUMBER})?`;
const WORD = "(?:pół|półtor(?:a|ej)|ćwierć|kilka|kilkanaście)(?!\\p{L})";
const ABOUT = "(?:(?:ok\\.?|około|ca\\.?)\\s+)?";

/** "500 g mąki", "2 płaskie łyżki cukru", "pół cebuli", "szczypta soli", "1 cebula". */
const AT_START = new RegExp(
  `^\\s*${ABOUT}(?:(?:${AMOUNT}|${WORD})\\s*${SIZE}?${UNIT}${END}|${WORD}|${AMOUNT}(?=\\s+\\p{L}|\\s*$)|${UNIT}(?<=\\p{L}{4})${END})`,
  "iu",
);

/** "Mąka pszenna – 500 g". Here a unit is needed, because "mąka typ 500" is no amount. */
const LATER = new RegExp(
  `(?<![\\p{L}\\d.,/])${ABOUT}(?:${AMOUNT})\\s*${UNIT}${END}`,
  "giu",
);

export type IngredientParts = { before: string; amount: string; after: string };

export function splitIngredient(text: string): IngredientParts {
  const start = AT_START.exec(text)?.[0];
  if (start) return { before: "", amount: start, after: text.slice(start.length) };

  const later = [...text.matchAll(LATER)];
  if (later.length !== 1) return { before: text, amount: "", after: "" };
  const { index, 0: amount } = later[0]!;
  return {
    before: text.slice(0, index),
    amount,
    after: text.slice(index + amount.length),
  };
}
