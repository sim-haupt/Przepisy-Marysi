import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { type DishImageRecipe, EnvValidationError, parseEnv } from "@przepisy/shared";
import { z } from "zod";
import { createDishPainter, DISH_IMAGE_SIZE } from "../src/dish-images/dish-painter";
import { DISH_PROMPT_VERSION, dishPrompt } from "../src/dish-images/prompt";
import { dishImageSettings } from "../src/env";
import { makeCopies, openImage } from "../src/photos/images";
import { detectImageType } from "../src/photos/signature";

const USAGE = `Makes photographs of invented recipes with the real OpenAI API, to look at them.
Each one is a paid request. Needs OPENAI_API_KEY.

  pnpm evaluate:dish-images                    All recipes
  pnpm evaluate:dish-images --recipe rosol     One recipe. Can be repeated
  pnpm evaluate:dish-images --model <name>     Another model than OPENAI_IMAGE_MODEL
  pnpm evaluate:dish-images --quality <level>  Another OPENAI_IMAGE_QUALITY
`;

/** Invented, and chosen for what can go wrong. */
const RECIPES: Record<string, DishImageRecipe> = {
  // A plain cake without anything on top: no berries, mint or icing.
  sernik: {
    name: "Sernik babci",
    ingredientGroups: [
      { name: "Spód", ingredients: ["200 g herbatników", "100 g masła"] },
      {
        name: "Masa serowa",
        ingredients: ["1 kg twarogu", "5 jajek", "200 g cukru", "budyń waniliowy"],
      },
    ],
    steps: [
      "Herbatniki pokruszyć, wymieszać z masłem i wyłożyć nimi tortownicę.",
      "Ser zmiksować z pozostałymi składnikami i wylać na spód.",
      "Piec 60 minut w 170 stopniach. Zostawić do ostygnięcia w piekarniku.",
    ],
    tips: ["Wierzch może lekko popękać."],
  },
  // A soup, whose noodles are in the tips only.
  rosol: {
    name: "Rosół z kury",
    ingredientGroups: [
      {
        name: null,
        ingredients: ["1 kura", "3 marchewki", "1 pietruszka", "kawałek selera", "sól"],
      },
    ],
    steps: ["Kurę zalać zimną wodą.", "Dodać warzywa i gotować powoli 3 godziny."],
    tips: ["Podawać z domowym makaronem i pokrojoną marchewką."],
  },
  // Something that is often shown raw or with a wrong filling.
  pierogi: {
    name: "Pierogi z kapustą i grzybami",
    ingredientGroups: [
      { name: "Ciasto", ingredients: ["500 g mąki", "1 szklanka ciepłej wody"] },
      {
        name: "Farsz",
        ingredients: ["1 kg kiszonej kapusty", "50 g suszonych grzybów", "1 cebula"],
      },
    ],
    steps: [
      "Zagnieść ciasto, wykrawać krążki i nakładać farsz.",
      "Gotować 3 minuty od wypłynięcia.",
      "Polać masłem z zeszkloną cebulą.",
    ],
    tips: [],
  },
};

const RESULTS = fileURLToPath(new URL("./results/", import.meta.url));

async function run() {
  const { values } = parseArgs({
    options: {
      recipe: { type: "string", multiple: true },
      model: { type: "string" },
      quality: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) return void process.stdout.write(USAGE);
  const env = parseEnv(z.object({ ...dishImageSettings, OPENAI_API_KEY: z.string() }), {
    ...process.env,
    ...(values.model && { OPENAI_IMAGE_MODEL: values.model }),
    ...(values.quality && { OPENAI_IMAGE_QUALITY: values.quality }),
  });
  const chosen = values.recipe ?? Object.keys(RECIPES);
  const unknown = chosen.filter((name) => !RECIPES[name]);
  if (unknown.length > 0) throw new Error(`Unknown recipe: ${unknown.join(", ")}`);

  const painter = createDishPainter(env);
  const { model, quality } = painter;
  process.stdout.write(
    `${model}, ${quality}, ${DISH_IMAGE_SIZE}, prompt ${DISH_PROMPT_VERSION}\n`,
  );
  await mkdir(RESULTS, { recursive: true });
  for (const name of chosen) {
    const start = Date.now();
    try {
      const { file, usage } = await painter.paint(
        { model, quality, prompt: dishPrompt(RECIPES[name]!) },
        new AbortController().signal,
      );
      const type = detectImageType(file);
      if (!type) throw new Error("The answer is not a supported image");
      // Exactly what the recipe page would show.
      const copies = await makeCopies(
        await openImage(file, type, 100_000_000),
        "DISH",
        0,
      );
      const path = `${RESULTS}dish-${name}-${model}-${quality}.webp`;
      await writeFile(path, copies.find(({ kind }) => kind === "DISPLAY")!.data);
      const seconds = Math.round((Date.now() - start) / 1000);
      process.stdout.write(
        `${name}: ${seconds} s, ${usage.inputTokens} + ${usage.outputTokens} tokens, ${path}\n`,
      );
    } catch (error) {
      process.exitCode = 1;
      process.stdout.write(`${name}: ${String(error)}\n`);
    }
  }
}

try {
  await run();
} catch (error) {
  process.exitCode = 1;
  const isExpected = error instanceof EnvValidationError;
  process.stderr.write(`${isExpected ? error.message : String(error)}\n`);
}
