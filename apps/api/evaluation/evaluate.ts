import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { EnvValidationError, parseEnv } from "@przepisy/shared";
import { z } from "zod";
import { recognitionSettings } from "../src/env";
import { makeCopies, openImage } from "../src/photos/images";
import { detectImageType } from "../src/photos/signature";
import {
  extractionSchema,
  readExtraction,
  type Source,
} from "../src/recognition/extraction";
import { PROMPT_VERSION } from "../src/recognition/prompt";
import {
  createRecipeReader,
  type Photo,
  type RecipeReader,
  type Usage,
} from "../src/recognition/recipe-reader";
import { cases, type EvaluationCase } from "./cases";
import { score } from "./score";

const USAGE = `Reads the test recipes with the real OpenAI API and reports every difference.
Each case is a paid request. Needs OPENAI_API_KEY.

  pnpm evaluate:recognition                    All cases
  pnpm evaluate:recognition --case printed     One case. Can be repeated
  pnpm evaluate:recognition --model <name>     Another model than OPENAI_MODEL
  pnpm evaluate:recognition --effort <level>   Another OPENAI_REASONING_EFFORT
  pnpm evaluate:recognition --private          Your own photographs instead, see docs/RECOGNITION.md
`;

const folder = (name: string) => fileURLToPath(new URL(`./${name}/`, import.meta.url));
const IMAGES = folder("images");
const PRIVATE = folder("private");
const RESULTS = folder("results");
const PARALLEL = 3;
const LIMIT_MS = 15 * 60_000;

/** A file in the private folder. Its photographs lie beside it. */
const privateCaseSchema = z.object({
  source: z.union([
    z.object({ photos: z.array(z.string()).min(1) }),
    z.object({ text: z.string().min(1) }),
  ]),
  answer: extractionSchema,
  isTranslated: z.boolean().optional(),
  unclearLines: z.array(z.string()).optional(),
});

async function readPrivateCases(): Promise<EvaluationCase[]> {
  if (!existsSync(PRIVATE)) return [];
  const files = (await readdir(PRIVATE)).filter((file) => file.endsWith(".json"));
  return Promise.all(
    files.map(async (file) => {
      const content: unknown = JSON.parse(await readFile(PRIVATE + file, "utf8"));
      const { isTranslated, unclearLines, ...rest } = privateCaseSchema.parse(content);
      return {
        ...rest,
        id: file.replace(/\.json$/, ""),
        topics: [],
        ...(isTranslated && { isTranslated }),
        ...(unclearLines && { unclearLines }),
      };
    }),
  );
}

/** Makes the same copy that the API makes of an uploaded photograph. */
async function readPhoto(path: string): Promise<Photo> {
  const file = await readFile(path);
  const type = detectImageType(file);
  if (!type) throw new Error(`${path} is not a supported image`);
  const copies = await makeCopies(
    await openImage(file, type, 100_000_000),
    "ORIGINAL",
    0,
  );
  return copies.find(({ kind }) => kind === "RECOGNITION")!;
}

async function ask(reader: RecipeReader, { source }: EvaluationCase, images: string) {
  const input =
    "text" in source
      ? source
      : {
          photos: await Promise.all(
            source.photos.map((name) => readPhoto(images + name)),
          ),
        };
  const id = await reader.submit(input, randomUUID());
  try {
    const end = Date.now() + LIMIT_MS;
    while (Date.now() < end) {
      const result = await reader.fetch(id);
      if (result) return result;
      await sleep(2_000);
    }
    await reader.cancel(id);
    throw new Error("OpenAI took too long");
  } finally {
    await reader.forget(id).catch(() => undefined);
  }
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      case: { type: "string", multiple: true },
      model: { type: "string" },
      effort: { type: "string" },
      private: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  const write = (text: string) => void process.stdout.write(text);
  if (values.help) {
    write(USAGE);
    return 0;
  }
  const settings = parseEnv(
    z.object({ ...recognitionSettings, OPENAI_API_KEY: z.string() }),
    {
      ...process.env,
      ...(values.model && { OPENAI_MODEL: values.model }),
      ...(values.effort && { OPENAI_REASONING_EFFORT: values.effort }),
    },
  );
  const all = values.private ? await readPrivateCases() : cases;
  const chosen = values.case ? all.filter(({ id }) => values.case?.includes(id)) : all;
  if (chosen.length === 0) {
    write(`No such case. There are: ${all.map(({ id }) => id).join(", ") || "none"}\n`);
    return 1;
  }

  const reader = createRecipeReader(settings);
  const { OPENAI_MODEL: model, OPENAI_REASONING_EFFORT: effort } = settings;
  write(
    `${chosen.length} cases, model ${model}, effort ${effort}, prompt ${PROMPT_VERSION}\n`,
  );

  const total: Usage = { inputTokens: 0, outputTokens: 0 };
  const report: object[] = [];
  let failed = 0;
  const waiting = [...chosen];
  const work = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const { id, source, answer, ...options } = next;
      const started = Date.now();
      let answered: string | null = null;
      let result = { errors: [] as string[], notes: [] as string[] };
      try {
        const { answer: given, usage } = await ask(
          reader,
          next,
          values.private ? PRIVATE : IMAGES,
        );
        answered = given;
        total.inputTokens += usage.inputTokens;
        total.outputTokens += usage.outputTokens;
        const read: Source =
          "text" in source ? source : { photoCount: source.photos.length };
        result = score(answer, readExtraction(given, read).recipes, read, options);
      } catch (error) {
        result.errors.push(`no result: ${(error as Error).message}`);
      }
      if (result.errors.length > 0) failed += 1;
      report.push({ id, ...result, answered });
      const seconds = Math.round((Date.now() - started) / 1000);
      write(
        [
          `\n${result.errors.length > 0 ? "FAILED" : "ok    "} ${id} (${seconds} s)`,
          ...result.errors.map((error) => `  error: ${error}`),
          ...result.notes.map((note) => `  note:  ${note}`),
          "",
        ].join("\n"),
      );
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));

  await mkdir(RESULTS, { recursive: true });
  const file = `${RESULTS}${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  await writeFile(
    file,
    JSON.stringify(
      { model, effort, prompt: PROMPT_VERSION, usage: total, report },
      null,
      2,
    ),
  );
  write(
    `\n${chosen.length - failed} of ${chosen.length} cases without errors. ` +
      `${total.inputTokens} input and ${total.outputTokens} output tokens.\n${file}\n`,
  );
  return failed > 0 ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  const reason =
    error instanceof EnvValidationError || error instanceof z.ZodError
      ? error.message
      : String(error);
  process.stderr.write(`${reason}\n\n${USAGE}`);
  process.exitCode = 1;
}
