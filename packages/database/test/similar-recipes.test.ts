import { expect, it } from "vitest";
import { recipeSimilarity } from "../src";

const sernik = {
  name: "Sernik babci Zosi",
  ingredients: ["1 kg twarogu", "6 jajek", "200 g cukru", "100 g masła", "rodzynki"],
};
const similarity = (name: string, ingredients: string[]) =>
  recipeSimilarity(sernik, { name, ingredients });

it("ignores capitals, accents, punctuation and the order of words in a name", () => {
  expect(similarity("SERNIK Zosi, babci!", ["cokolwiek"])).toBeGreaterThan(0);
  expect(
    recipeSimilarity(
      { name: "Żurek", ingredients: ["zakwas"] },
      { name: "zurek", ingredients: ["mąka"] },
    ),
  ).toBeGreaterThan(0);
});

it("finds a similar name with mostly the same ingredients, in any amount and form", () => {
  const same = ["1,5 kg twarogu", "8 jaj", "cukier 25 dag", "kostka masła"];
  expect(similarity("Sernik babci", same)).toBeGreaterThan(0);
  expect(similarity("Sernik babci", ["ciastka", "mascarpone", "śmietanka"])).toBe(0);
});

it("finds the same ingredients under another name, but only in a long list", () => {
  expect(similarity("Ciasto na niedzielę", sernik.ingredients)).toBeGreaterThan(0);
  const dough = ["500 g mąki", "2 jajka", "szczypta soli"];
  expect(
    recipeSimilarity(
      { name: "Kluski", ingredients: dough },
      { name: "Naleśniki", ingredients: dough },
    ),
  ).toBe(0);
});

it("does not confuse two soups", () => {
  expect(
    recipeSimilarity(
      {
        name: "Zupa pomidorowa",
        ingredients: ["marchew", "pietruszka", "rosół", "pomidory", "ryż"],
      },
      {
        name: "Zupa ogórkowa",
        ingredients: ["marchew", "pietruszka", "rosół", "ogórki", "ziemniaki"],
      },
    ),
  ).toBe(0);
});
