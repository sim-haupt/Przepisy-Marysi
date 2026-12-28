import { randomUUID } from "node:crypto";
import { normalizeName } from "@przepisy/shared";
import type { useTestDatabase } from "./fixtures";

/*
 * Thousands of invented recipes for measuring the search. This is a helper of the tests: it
 * takes the temporary database of a test file and nothing else, so it cannot reach a database
 * with real recipes.
 */

const DISHES =
  "Sernik Szarlotka Makowiec Piernik Jabłecznik Zupa Rosół Żurek Barszcz Krupnik Bigos Gulasz " +
  "Pierogi Kopytka Naleśniki Placki Racuchy Kotlety Klopsiki Gołąbki Pasztet Sałatka Surówka " +
  "Zapiekanka Potrawka Pieczeń Kompot Konfitura Drożdżówki Chałka";
const KINDS =
  "domowy babci świąteczny kruchy tradycyjny wiejski kremowy pieczony duszony jesienny letni " +
  "niedzielny szybki prosty wykwintny";
const ADDITIONS =
  "jabłkami śliwkami grzybami kapustą serem makiem rodzynkami orzechami kurczakiem ryżem kaszą " +
  "wiśniami boczkiem szpinakiem dynią malinami cebulą czosnkiem koperkiem śmietaną";
const AMOUNTS = [
  "300 g",
  "1,5 kg",
  "2 łyżki",
  "pół szklanki",
  "szczypta",
  "20 dag",
  "3",
  "garść",
];
const INGREDIENTS =
  "mąki,mąki pszennej,cukru,cukru pudru,soli,masła,mleka,śmietany,twarogu,jajek,jabłek," +
  "kwaśnych jabłek,śliwek,suszonych śliwek,rodzynek,orzechów włoskich,maku,miodu,drożdży," +
  "ziemniaków,marchewki,pietruszki,selera,cebuli,czosnku,kiszonej kapusty,buraków,ogórków," +
  "pomidorów,papryki,dyni,białej fasoli,grochu,szpinaku,suszonych grzybów,koperku,majeranku," +
  "pieprzu,ryżu,kaszy gryczanej,makaronu,bułki tartej,wołowiny,wieprzowiny,kurczaka,boczku," +
  "kiełbasy,śledzi,oleju,octu,soku jabłkowego,soku z cytryny,wody,wanilii,cynamonu";
const TAGS =
  "Wigilia,Wielkanoc,Od babci,Na niedzielę,Szybkie,Dla dzieci,Na zimę,Bez mięsa,Jabłkowe";
/** Rare words, so that the number of different words is realistic too. */
const SYLLABLES = "ba ce do fi gu ja ko li mo ne pa ro sza tu wi za cho dze rzy ło".split(
  " ",
);

/** The same numbers in every run. */
function createRandom() {
  let state = 20_261_228;
  return (limit: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return Math.floor((state / 0x80000000) * limit);
  };
}

/** Writes in bulk, because thousands of calls of the access layer would take minutes. */
export async function addManyRecipes(
  { client }: Pick<ReturnType<typeof useTestDatabase>, "client">,
  count: number,
) {
  const random = createRandom();
  const pick = (list: string, separator = " ") => {
    const items = list.split(separator);
    return items[random(items.length)]!;
  };
  const rareWord = () =>
    Array.from({ length: 3 }, () => SYLLABLES[random(SYLLABLES.length)]).join("");

  const categories = await client.category.findMany();
  const tags = await client.tag.createManyAndReturn({
    data: TAGS.split(",").map((name) => ({ name, normalizedName: normalizeName(name) })),
  });
  const recipes = Array.from({ length: count }, (_, index) => ({
    id: randomUUID(),
    name:
      `${pick(DISHES)} ${pick(KINDS)} z ${pick(ADDITIONS)}` +
      (index % 5 === 0 ? ` ${rareWord()}` : ""),
    status: "PUBLISHED" as const,
    isFavourite: random(10) === 0,
    createdAt: new Date(Date.UTC(2020, 0, 1) + index * 3_600_000),
  }));
  const groups = recipes.map(({ id }) => ({
    id: randomUUID(),
    recipeId: id,
    position: 0,
  }));
  const ingredients = groups.flatMap(({ id }) =>
    Array.from({ length: 6 + random(7) }, (_, position) => ({
      groupId: id,
      position,
      text:
        `${AMOUNTS[random(AMOUNTS.length)]} ${pick(INGREDIENTS, ",")}` +
        (random(8) === 0 ? ` ${rareWord()}` : ""),
    })),
  );

  await client.$transaction([
    client.recipe.createMany({ data: recipes }),
    client.ingredientGroup.createMany({ data: groups }),
    client.ingredient.createMany({ data: ingredients }),
    client.preparationStep.createMany({
      data: recipes.map(({ id }) => ({
        recipeId: id,
        position: 0,
        text: "Wymieszać i upiec.",
      })),
    }),
    client.recipeCategory.createMany({
      data: recipes.map(({ id }) => ({
        recipeId: id,
        categoryId: categories[random(categories.length)]!.id,
      })),
    }),
    client.recipeTag.createMany({
      data: recipes
        .filter(() => random(3) === 0)
        .map(({ id }) => ({ recipeId: id, tagId: tags[random(tags.length)]!.id })),
    }),
  ]);
  // What PostgreSQL does by itself some time after so many changes.
  await client.$executeRaw`VACUUM ANALYZE`;
  return { categories, tags, ingredients: ingredients.length };
}
