import {
  createRecipe,
  type DatabaseClient,
  inTransaction,
  listCategories,
  moveRecipeToTrash,
} from "@przepisy/database";
import type { Env } from "../env";
import { fixtureRecipes } from "./fixture-recipes";

const USAGE = `Invented recipes for development. Works only with NODE_ENV=development and a
database on this computer.

  pnpm fixtures add      Add the example recipes that are missing
  pnpm fixtures remove   Remove them again, and nothing else
  pnpm fixtures clean    Remove what the end-to-end tests have written
  pnpm fixtures trash <id>
                         Move a recipe of the end-to-end tests to the trash, which the app
                         cannot do yet
`;

/** Marks what this command has created. It never touches a recipe without this note. */
export const FIXTURE_NOTE = "[przykład] Wymyślony przepis do testów (pnpm fixtures).";

/** Marks what the end-to-end tests write, in the notes of recipes and in names of labels. */
export const TEST_MARK = "[e2e]";

/** The model of the imports that the end-to-end tests make, with a stand-in for OpenAI. */
const TEST_MODEL = "e2e";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** Runs one command and returns the exit code of the process. */
export async function runFixtures(
  args: string[],
  {
    db,
    env,
    write,
  }: {
    db: DatabaseClient;
    env: Pick<Env, "NODE_ENV" | "DATABASE_URL">;
    write: (text: string) => void;
  },
): Promise<number> {
  const isLocal = LOCAL_HOSTS.includes(new URL(env.DATABASE_URL).hostname);
  if (env.NODE_ENV !== "development" || !isLocal) {
    write("Refused: example recipes are only for a local development database.\n");
    return 1;
  }

  const [command, ...rest] = args;
  if (rest.length === 0 && command === "add") {
    const added = await addFixtures(db);
    write(`Added ${added} example recipes.\n`);
    return 0;
  }
  if (rest.length === 0 && command === "remove") {
    const { count } = await db.recipe.deleteMany({
      where: { personalNotes: FIXTURE_NOTE },
    });
    write(`Removed ${count} example recipes.\n`);
    return 0;
  }
  if (rest.length === 0 && command === "clean") {
    await db.importJob.deleteMany({
      where: { OR: [{ model: TEST_MODEL }, { sourceText: { startsWith: TEST_MARK } }] },
    });
    const { count } = await db.recipe.deleteMany({
      where: { personalNotes: { startsWith: TEST_MARK } },
    });
    await db.tag.deleteMany({ where: { name: { startsWith: TEST_MARK } } });
    await db.category.deleteMany({ where: { name: { startsWith: TEST_MARK } } });
    write(`Removed ${count} recipes of the end-to-end tests.\n`);
    return 0;
  }
  if (rest.length === 1 && command === "trash") {
    const recipe = await db.recipe.findFirst({
      where: { id: rest[0], personalNotes: { startsWith: TEST_MARK } },
    });
    if (!recipe) {
      write("There is no such recipe of the end-to-end tests.\n");
      return 1;
    }
    await moveRecipeToTrash(db, recipe.id);
    write("Moved the recipe to the trash.\n");
    return 0;
  }
  write(USAGE);
  return 1;
}

function addFixtures(db: DatabaseClient): Promise<number> {
  return inTransaction(db, async (tx) => {
    const present = await tx.recipe.findMany({ where: { personalNotes: FIXTURE_NOTE } });
    const names = new Set(present.map((recipe) => recipe.name));
    const missing = fixtureRecipes.filter((recipe) => !names.has(recipe.name));
    // The user can rename and delete categories, so some may not exist.
    const categories = new Map(
      (await listCategories(tx)).map((category) => [category.name, category.id]),
    );
    // The first recipe of the list is created last and is therefore shown first.
    for (const { name, categories: wanted, ingredients, step } of missing.toReversed()) {
      await createRecipe(
        tx,
        {
          name,
          personalNotes: FIXTURE_NOTE,
          ingredientGroups: [{ name: null, ingredients }],
          steps: [step],
          tips: [],
          categoryIds: wanted.flatMap((category) => categories.get(category) ?? []),
          tagIds: [],
        },
        "PUBLISHED",
      );
    }
    return missing.length;
  });
}
