import { type RecipeOrder, searchStem, searchWords } from "@przepisy/shared";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createRecipe,
  ensureTags,
  findRecipes,
  inTransaction,
  moveRecipeToTrash,
  setFavourite,
  suggest,
} from "../../src";
import { content, useTestDatabase } from "./fixtures";

const db = useTestDatabase();

beforeEach(async () => {
  await db.client.recipe.deleteMany();
  await db.client.tag.deleteMany();
});

const add = async (name: string, ingredients = ["sól"], tags: string[] = []) =>
  createRecipe(
    db.client,
    content({
      name,
      ingredientGroups: [{ name: null, ingredients }],
      tagIds: await ensureTags(db.client, tags),
    }),
    "PUBLISHED",
  );

async function find(search: string, order: RecipeOrder = "name") {
  const { recipes, total } = await findRecipes(db.client, { search, order, limit: 24 });
  expect(total).toBe(recipes.length);
  return recipes.map((recipe) => recipe.name);
}

const suggestions = async (text: string) => {
  const { recipes, ingredients, tags } = await suggest(db.client, text);
  const names = (list: { name: string }[]) => list.map(({ name }) => name);
  return { recipes: names(recipes), ingredients, tags: names(tags) };
};

describe("the rules in PostgreSQL", () => {
  const TEXTS = [
    "ZAŻÓŁĆ Gęślą Jaźń",
    "ąćęłńóśźż ĄĆĘŁŃÓŚŹŻ",
    "Źdźbło".normalize("NFD"),
    "„Crème brûlée” – 1,5 l; pół-na-pół!",
    "?!",
    "jabłko jabłka jabłek jabłkami mąka mąki mące jajko jajek jaj jaja jajami",
    "cukier cukru kapuście cieście ciastem maśle serze serów soli śmietanie sałacie",
    "ziemniaków marchwi marchew marchewek wiśniami drożdży śledzie pierogów żurku",
    "kurczakiem wodzie pszennej słodkiego słodkich makowca orzechami bazylii babci babcią",
    "liście owoców makowiec twarogiem kremem dżemu zupach ich ocet 100 g 2x kotlecie",
  ];

  it("are the same as in TypeScript", async () => {
    for (const text of TEXTS) {
      const [row] = await db.client.$queryRaw<{ words: string; stems: string }[]>`
        SELECT search_words(${text}) AS words, search_stems(${text}) AS stems`;
      const words = searchWords(text);
      expect(row!.words.trim()).toBe(words.join(" "));
      expect(row!.stems.trim()).toBe(words.map(searchStem).join(" "));
    }
  });

  it("are used by the indexes", async () => {
    await add("Żurek na zakwasie");
    const plans = await inTransaction(db.client, async (tx) => {
      // A table this small is normally read in full.
      await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
      return JSON.stringify([
        await tx.$queryRaw`
          EXPLAIN SELECT id FROM recipe WHERE search_words(name) LIKE '% zur%'
            OR search_stems(name) LIKE '% zurk %'`,
        await tx.$queryRaw`
          EXPLAIN SELECT id FROM ingredient WHERE 'zakwsa' <% search_words(text)
            OR search_stems(text) LIKE '% zakwas %'`,
      ]);
    });
    for (const index of [
      "recipe_name_words_idx",
      "recipe_name_stems_idx",
      "ingredient_text_words_idx",
      "ingredient_text_stems_idx",
    ]) {
      expect(plans).toContain(index);
    }
  });
});

describe("a search", () => {
  it.each([
    ["zurek", "Żurek"],
    ["ŻUREK", "Żurek"],
    ["żurku", "Żurek"],
    ["jablko", "Ciasto z jabłkiem"],
    ["jabłka", "Ciasto z jabłkiem"],
    ["golabki", "Gołąbki"],
    ["gołąb", "Gołąbki"],
    ["łąbki", "Gołąbki"],
    ["sledz", "Śledzie w oleju"],
    ["slędzia", "Śledzie w oleju"],
    ["pączek", "Pączki"],
    ["zrazy wolowe", "Zrazy wołowe"],
    ["wołowy zraz", "Zrazy wołowe"],
    ["źrazy", "Zrazy wołowe"],
    ["sernika", "Sernik"],
    ["ser", "Sernik"],
  ])("for %s finds %s", async (search, name) => {
    for (const other of [
      "Żurek",
      "Ciasto z jabłkiem",
      "Gołąbki",
      "Śledzie w oleju",
      "Pączki",
      "Zrazy wołowe",
      "Sernik",
    ]) {
      await add(other);
    }
    expect(await find(search)).toEqual([name]);
  });

  it("finds all forms of an ingredient", async () => {
    await add("Szarlotka", ["1 kg kwaśnych jabłek", "300 g mąki pszennej"]);
    await add("Surówka", ["2 jabłka"]);
    await add("Racuchy", ["1 jabłko", "szklanka mąki"]);
    await add("Bigos", ["kapusta", "sól do smaku"]);
    expect(await find("jablko")).toEqual(["Racuchy", "Surówka", "Szarlotka"]);
    expect(await find("maka")).toEqual(["Racuchy", "Szarlotka"]);
    expect(await find("mąka")).toEqual(["Racuchy", "Szarlotka"]);
    // Not in "smaku".
    expect(await find("mak")).toEqual(["Racuchy", "Szarlotka"]);
  });

  it("needs every word, wherever it is", async () => {
    await add("Kurczak curry", ["200 g ryżu"]);
    await add("Kurczak pieczony", ["ziemniaki"]);
    await add("Ryż na mleku", ["mleko"]);
    await add("Potrawka", ["1 kurczak", "ryż"]);
    await add("Risotto", ["ryż"], ["Z kurczakiem"]);
    expect(await find("kurczak ryz")).toEqual(["Kurczak curry", "Potrawka", "Risotto"]);
    expect(await find("ryz z kurczakiem")).toHaveLength(3);
  });

  it("covers names, ingredients and tags, and nothing else", async () => {
    await createRecipe(
      db.client,
      content({
        name: "Placek",
        ingredientGroups: [{ name: "Polewa", ingredients: ["mleko"] }],
        steps: ["Dodać wanilię."],
        tips: ["Najlepszy z kawą."],
        personalNotes: "Od cioci",
        tagIds: await ensureTags(db.client, ["Wigilia"]),
      }),
      "PUBLISHED",
    );
    for (const search of ["placek", "mleka", "wigilijny", "wigilii"]) {
      const isFound = search !== "wigilijny";
      expect(await find(search), search).toHaveLength(isFound ? 1 : 0);
    }
    for (const search of ["polewa", "wanilia", "kawa", "ciocia"]) {
      expect(await find(search), search).toEqual([]);
    }
  });

  it("understands misspelled words, but only when nothing fits exactly", async () => {
    await add("Sernik", ["twaróg"]);
    await add("Pierogi ruskie", ["mąka"]);
    await add("Gołąbki", ["kapusta", "ryż"]);
    await add("Sałatka", ["oliwki"]);
    await add("Kompot", ["śliwki"]);
    expect(await find("sernk")).toEqual(["Sernik"]);
    expect(await find("pirogi")).toEqual(["Pierogi ruskie"]);
    expect(await find("ruskie pieorgi")).toEqual(["Pierogi ruskie"]);
    expect(await find("gołompki")).toEqual(["Gołąbki"]);
    expect(await find("rzyż kapósta")).toEqual(["Gołąbki"]);
    // One letter apart, but both words exist.
    expect(await find("śliwki")).toEqual(["Kompot"]);
    expect(await find("czekolada")).toEqual([]);
    expect(await find("sernk czekolada")).toEqual([]);
  });

  it("ignores drafts and the trash, also when it corrects a word", async () => {
    await createRecipe(db.client, content({ name: "Sernk szkic" }));
    await moveRecipeToTrash(db.client, (await add("Sernk stary")).id);
    await add("Sernik");
    expect(await find("sernk")).toEqual(["Sernik"]);
  });

  it("keeps the filters when it corrects a word", async () => {
    await add("Sernik");
    const marked = await add("Sernik z rosą");
    await setFavourite(db.client, marked.id, true);
    const selection = { onlyFavourites: true, limit: 24 };
    const corrected = await findRecipes(db.client, { ...selection, search: "sernk" });
    expect(corrected.recipes.map(({ name }) => name)).toEqual(["Sernik z rosą"]);
    // The word exists, only not among the favourites. That is no reason to guess.
    await add("Pasztet");
    const none = await findRecipes(db.client, { ...selection, search: "pasztet" });
    expect(none.total).toBe(0);
  });

  it("survives long and strange input", async () => {
    await add("Sernik");
    expect(await find("a".repeat(200))).toEqual([]);
    expect(await find("ab cd ef gh ij kl mn op qr st uv wx yz ".repeat(5))).toEqual([]);
    expect(await find("'; DROP TABLE recipe; --")).toEqual([]);
    expect(await find("sernik 😀")).toEqual(["Sernik"]);
  });
});

describe("the order of results", () => {
  it("goes from the exact name to ingredients and tags", async () => {
    await add("Kruszonka", ["sernik na spód"]);
    await add("Ciasto babci", ["cukier"], ["Sernik"]);
    await add("Domowy sernik");
    await add("Sernik z rodzynkami");
    await add("Sernik");
    const expected = [
      "Sernik",
      "Sernik z rodzynkami",
      "Domowy sernik",
      "Ciasto babci",
      "Kruszonka",
    ];
    expect(await find("sernik")).toEqual(expected);
    expect(await find("SERNIK ")).toEqual(expected);
    // Also for a misspelled word.
    expect(await find("sernk")).toEqual(expected);
  });

  it("puts whole words before beginnings, and beginnings before parts", async () => {
    await add("C", ["podgrzybki"]);
    await add("B", ["zupa grzybowa"]);
    await add("A", ["farsz grzybkowy"]);
    await add("D", ["200 g grzybów"]);
    expect(await find("grzyb")).toEqual(["D", "A", "B", "C"]);
  });

  it("follows the chosen order among equally good results", async () => {
    for (const name of ["Zupa jarzynowa", "Zupa grzybowa", "Zupa owocowa"])
      await add(name);
    await add("Zupa");
    expect(await find("zupa", "newest")).toEqual([
      "Zupa",
      "Zupa owocowa",
      "Zupa grzybowa",
      "Zupa jarzynowa",
    ]);
    expect(await find("zupa", "name-reversed")).toEqual([
      "Zupa",
      "Zupa owocowa",
      "Zupa jarzynowa",
      "Zupa grzybowa",
    ]);
  });
});

describe("suggestions", () => {
  it("are grouped, short and without repetition", async () => {
    await add("Jabłka pod kruszonką", ["1 kg jabłek"], ["Jabłkowe"]);
    await add("Jabłecznik", ["1,5 kg jabłek", "2 łyżki masła"]);
    await add("Racuchy", ["2 jabłka", "200 ml soku jabłkowego", "sól do smaku"]);
    await add("Kompot", ["sok jabłkowy", "jabłko"]);
    expect(await suggestions("jab")).toEqual({
      recipes: ["Jabłecznik", "Jabłka pod kruszonką"],
      ingredients: ["Jabłka", "Sok jabłkowy"],
      tags: ["Jabłkowe"],
    });
    // "do smaku" is not what the ingredient is.
    expect((await suggestions("sma")).ingredients).toEqual([]);
  });

  it("understand misspelled words", async () => {
    await add("Sernik", ["twaróg"]);
    expect((await suggestions("sernk")).recipes).toEqual(["Sernik"]);
    expect((await suggestions("twark")).ingredients).toEqual(["Twaróg"]);
  });

  it("offer only what leads to a recipe", async () => {
    await ensureTags(db.client, ["Jarskie"]);
    await moveRecipeToTrash(db.client, (await add("Jarmuż", ["jarmuż"], ["Jare"])).id);
    await createRecipe(db.client, content({ name: "Jarzynowa" }));
    const nothing = { recipes: [], ingredients: [], tags: [] };
    expect(await suggestions("jar")).toEqual(nothing);
    expect(await suggestions(" ?")).toEqual(nothing);
    expect(await suggestions("")).toEqual(nothing);
  });

  it("lead to results when an ingredient is searched for", async () => {
    await add("Naleśniki", ["250 g mąki pszennej", "0,5 l tłustego mleka", "3 jajka"]);
    for (const start of ["mak", "mle", "jaj"]) {
      const [name] = (await suggestions(start)).ingredients;
      expect(await find(name!), name).toEqual(["Naleśniki"]);
    }
  });

  it("stay few", async () => {
    for (let i = 0; i < 8; i++)
      await add(`Ser ${"abcdefgh"[i]}x`, [`ser ${"abcdefgh"[i]}x`]);
    const { recipes, ingredients } = await suggestions("ser");
    expect(recipes).toHaveLength(4);
    expect(ingredients).toHaveLength(4);
  });
});
