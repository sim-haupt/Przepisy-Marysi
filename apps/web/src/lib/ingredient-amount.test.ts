import { expect, it } from "vitest";
import { splitIngredient } from "./ingredient-amount";

it.each([
  ["500 g mąki", "500 g"],
  ["500g mąki", "500g"],
  ["1,5 kg jabłek", "1,5 kg"],
  ["2–3 łyżki cukru", "2–3 łyżki"],
  ["1 1/2 szklanki mleka", "1 1/2 szklanki"],
  ["1½ szklanki mleka", "1½ szklanki"],
  ["ok. 250 ml wody", "ok. 250 ml"],
  ["2 płaskie łyżeczki soli", "2 płaskie łyżeczki"],
  ["3 duże jajka", "3"],
  ["1 cebula", "1"],
  ["pół kostki masła", "pół kostki"],
  ["pół cebuli", "pół"],
  ["szczypta soli", "szczypta"],
  ["garść rodzynek", "garść"],
  ["1 l mleka", "1 l"],
  ["2 łyżki", "2 łyżki"],
  ["2 szt. papryki", "2 szt."],
  ["Mąka pszenna – 500 g", "500 g"],
  ["Mleko 3,2% 250 ml", "250 ml"],
])("%s: the amount is %s", (text, amount) => {
  expect(splitIngredient(text).amount).toBe(amount);
});

it.each([
  "sól i pieprz",
  "mąka typ 500",
  "śmietana 18%",
  "2% mleko",
  "7-zbożowy chleb",
  "półksiężyce drożdżowe",
  "masło 100 g lub olej 80 ml",
  "goździki",
  "",
])("%s: nothing is marked where it is not clear", (text) => {
  expect(splitIngredient(text).amount).toBe("");
});

it("never changes the text", () => {
  for (const text of [
    " 500 g  mąki\ntortowej ",
    "Cukier: 2 łyżki, czubate",
    "½ cytryny",
  ]) {
    const { before, amount, after } = splitIngredient(text);
    expect(before + amount + after).toBe(text);
  }
});
