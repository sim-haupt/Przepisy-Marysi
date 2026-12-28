import { expect, it } from "vitest";
import { createRecipe, inTransaction } from "../../src";
import { content, useTestDatabase } from "./fixtures";

// The search itself comes in a later phase. This shows that the database is ready for it.

const db = useTestDatabase();

it("compares text without accents and capitals", async () => {
  const [row] = await db.client.$queryRaw<{ text: string }[]>`
    SELECT search_text('ZAŻÓŁĆ Gęślą Jaźń') AS text`;
  expect(row?.text).toBe("zazolc gesla jazn");
});

it("finds a misspelled recipe name through the index", async () => {
  await createRecipe(db.client, content({ name: "Żurek na zakwasie" }));
  await createRecipe(db.client, content({ name: "Pierogi ruskie" }));

  const [found, plan] = await inTransaction(db.client, async (tx) => {
    // A table this small is normally read in full.
    await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
    return [
      await tx.$queryRaw<{ name: string }[]>`
        SELECT name FROM recipe WHERE search_text('zurrek') <% search_text(name)`,
      await tx.$queryRaw<Record<string, string>[]>`
        EXPLAIN SELECT name FROM recipe WHERE search_text('zurrek') <% search_text(name)`,
    ] as const;
  });
  expect(found).toEqual([{ name: "Żurek na zakwasie" }]);
  expect(JSON.stringify(plan)).toContain("recipe_name_search_idx");
});
