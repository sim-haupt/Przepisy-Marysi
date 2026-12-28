import { describe, expect, it } from "vitest";
import {
  correctTerm,
  ingredientKey,
  ingredientName,
  matchesTerm,
  searchStem,
  searchTerms,
  searchWords,
  spellingDistance,
} from "../src";

const stems = (text: string) => new Set(searchWords(text).map(searchStem));

describe("words", () => {
  it("removes every Polish accent, capitals and punctuation", () => {
    expect(searchWords("ąćęłńóśźż ĄĆĘŁŃÓŚŹŻ")).toEqual(["acelnoszz", "acelnoszz"]);
    expect(searchWords("  Żurek, (2 l)\nna-zakwasie! ")).toEqual(
      "zurek 2 l na zakwasie".split(" "),
    );
    expect(searchWords("„?!” – …")).toEqual([]);
  });

  it("does not depend on how an accent is stored", () => {
    const text = "Źdźbło żółtej gęśi";
    expect(searchWords(text.normalize("NFD"))).toEqual(searchWords(text));
  });

  it("leaves small words out of a search, unless there is nothing else", () => {
    expect(searchTerms("zupa z dyni i imbiru")).toEqual(["zupa", "dyni", "imbiru"]);
    expect(searchTerms("ciasto bez cukru")).toEqual(["ciasto", "bez", "cukru"]);
    expect(searchTerms("na")).toEqual(["na"]);
    expect(searchTerms("ser ser SER")).toEqual(["ser"]);
    expect(searchTerms("?")).toEqual([]);
  });
});

describe("forms of a word", () => {
  it.each([
    "jabłko jabłka jabłek jabłkiem jabłkami jabłku",
    "mąka mąki mące mąkę mąką mąk",
    "jajko jajka jajek jaja jaj jajkami",
    "cukier cukru cukrem cukrze",
    "kapusta kapusty kapuście kapustą",
    "ciasto ciasta cieście ciastem ciast",
    "masło masła maśle masłem",
    "ser sera serem serze serów",
    "sól soli solą",
    "śmietana śmietany śmietanie śmietaną",
    "sałata sałaty sałacie",
    "ziemniak ziemniaki ziemniaków ziemniakami",
    "marchew marchwi marchwią",
    "marchewka marchewki marchewek marchewce",
    "wiśnia wiśni wiśnie wiśniami",
    "drożdże drożdży drożdżami",
    "śledź śledzie śledzia śledzi",
    "pieróg pierogi pierogów pierogami",
    "żurek żurku żurkiem",
    "kurczak kurczaka kurczakiem kurczaków",
    "woda wody wodzie wodą",
    "pszenna pszennej pszenną",
    "słodki słodka słodkiej słodkiego słodkie słodkich",
    "makowiec makowca makowce",
    "orzech orzechy orzechów orzechami",
    "bazylia bazylii bazylię",
    "babcia babci babcię babcią",
  ])("have one stem: %s", (forms) => {
    expect([...stems(forms)]).toHaveLength(1);
  });

  it("keeps different words apart", () => {
    const words = "ser sernik seler sól sos ryż ryba mąka makaron kasza babka babcia";
    expect(stems(words).size).toBe(words.split(" ").length);
  });
});

describe("matching", () => {
  const matches = (text: string, term: string) =>
    matchesTerm(searchWords(text), searchWords(term)[0]!);

  it("finds beginnings, parts and other forms", () => {
    expect(matches("Jabłecznik", "jab")).toBe(true);
    expect(matches("Drożdżówki", "żdżów")).toBe(true);
    expect(matches("300 g mąki", "maka")).toBe(true);
    expect(matches("Zupa z cukinii", "cukinia")).toBe(true);
    expect(matches("Lody śmietanowe", "śmietana")).toBe(true);
    expect(matches("Ciasto cytrynowe", "cytryna")).toBe(true);
  });

  it("does not find short words inside others", () => {
    expect(matches("sól do smaku", "mak")).toBe(false);
    expect(matches("deser", "ser")).toBe(false);
  });
});

describe("spelling", () => {
  const known = searchWords(
    "sernik sernika bigos żurek pierogi jabłka jabłecznik gołąbki kurczak szarlotka " +
      "ogórki chrzan oliwki śliwki spaghetti naleśniki ryż ryby mąka makaron kasza",
  );

  it.each([
    ["sernk", "sernik"],
    ["bigso", "bigos"],
    ["zruek", "zurek"],
    ["rzurek", "zurek"],
    ["pirogi", "pierogi"],
    ["jabko", "jablka"],
    ["gołompki", "golabki"],
    ["kurcak", "kurczak"],
    ["ogurki", "ogorki"],
    ["hżan", "chrzan"],
    ["slifki", "sliwki"],
    ["spagetti", "spaghetti"],
    ["nalesinki", "nalesniki"],
    ["szarltk", "szarlotka"],
  ])("understands %s", (typed, meant) => {
    expect(correctTerm(searchWords(typed)[0]!, known)).toEqual([meant]);
  });

  it("does not guess when nothing is close", () => {
    for (const term of ["xyz", "czekolada", "ser", "qqqq"]) {
      expect(correctTerm(term, known)).toEqual([]);
    }
  });

  it("counts a swap of two letters as one mistake", () => {
    expect(spellingDistance("bigso", "bigos")).toBe(1);
    expect(spellingDistance("", "ser")).toBe(3);
    expect(spellingDistance("ser", "ser")).toBe(0);
  });
});

describe("names of ingredients", () => {
  it.each([
    ["1,5 kg kwaśnych jabłek (szara reneta)", "Kwaśne jabłka"],
    ["2 duże jabłka", "Jabłka"],
    ["300 g mąki pszennej", "Mąka pszenna"],
    ["pół szklanki mleka", "Mleko"],
    ["½ szklanki cukru", "Cukier"],
    ["200g masła, miękkiego", "Masło"],
    ["sól do smaku", "Sól"],
    ["2 łyżki soku z cytryny", "Sok z cytryny"],
    ["sok jabłkowy", "Sok jabłkowy"],
    ["1 kg białego sera", "Biały ser"],
    ["200 g gęstego mleka", "Gęste mleko"],
    ["ok. 200 ml słodkiej śmietany 30%", "Słodka śmietana"],
    ["1 łyżeczka proszku do pieczenia", "Proszek do pieczenia"],
    ["olej do smażenia", "Olej"],
    ["przyprawa do piernika", "Przyprawa do piernika"],
    ["3 ząbki czosnku", "Czosnek"],
    ["100 g topinamburu", "Topinamburu"],
    ["1 l", null],
  ])("%s", (text, name) => {
    expect(ingredientName(text)).toBe(name);
  });

  it("finds the original text again", () => {
    for (const text of [
      "300 g mąki pszennej",
      "1 kg jabłek",
      "sól",
      "6 jaj",
      "10 dag soli",
    ]) {
      const words = searchWords(text);
      const terms = searchTerms(ingredientName(text)!);
      expect(terms.every((term) => matchesTerm(words, term))).toBe(true);
    }
    expect(ingredientKey("Jabłka")).toBe(ingredientKey("Jabłko"));
  });
});
