import { describe, expect, it } from "vitest";
import {
  categoryNameSchema,
  importDraftContentSchema,
  normalizeName,
  publishedRecipeSchema,
  recipeDraftSchema,
} from "../src";

const complete = {
  name: "Placek",
  personalNotes: null,
  ingredientGroups: [{ name: null, ingredients: ["2–3 jabłka"] }],
  steps: ["Piec 45 minut w 180°C, potem  studzić\n10 min."],
  tips: [],
  categoryIds: [],
  tagIds: [],
};
const empty = { ...complete, name: null, ingredientGroups: [], steps: [] };

describe("recipe schemas", () => {
  it("accept a complete recipe without changing its text", () => {
    expect(publishedRecipeSchema.parse(complete)).toEqual(complete);
  });

  it("accept an incomplete recipe only as a draft", () => {
    expect(recipeDraftSchema.parse(empty)).toEqual(empty);
    const paths = publishedRecipeSchema
      .safeParse(empty)
      .error?.issues.map(({ path }) => path.join("."));
    expect(paths).toEqual(["name", "ingredientGroups"]);
  });

  it("accept a recipe without preparation steps", () => {
    expect(publishedRecipeSchema.safeParse({ ...complete, steps: [] }).success).toBe(
      true,
    );
  });

  it("require an ingredient, not only a group", () => {
    const ingredientGroups = [{ name: "Krem", ingredients: [] }];
    expect(
      publishedRecipeSchema.safeParse({ ...complete, ingredientGroups }).success,
    ).toBe(false);
  });

  it("reject a missing field, because saving would erase it", () => {
    const withoutTips = { ...complete, tips: undefined };
    expect(recipeDraftSchema.safeParse(withoutTips).success).toBe(false);
  });

  it("reject blank lines", () => {
    expect(recipeDraftSchema.safeParse({ ...complete, steps: ["  "] }).success).toBe(
      false,
    );
  });

  it("drop categories and tags from an import", () => {
    const line = { id: "0197b1a0-0000-7000-8000-000000000001", text: "2–3 jabłka" };
    const found = importDraftContentSchema.parse({
      ...complete,
      ingredientGroups: [{ id: line.id, name: null, ingredients: [line] }],
      steps: [line],
      uncertainties: [],
      problems: [],
    });
    expect(found).not.toHaveProperty("categoryIds");
    expect(found.steps).toEqual([line]);
  });
});

describe("names", () => {
  it("are tidied for display", () => {
    expect(categoryNameSchema.parse("  Dania   główne ")).toBe("Dania główne");
    expect(categoryNameSchema.safeParse("   ").success).toBe(false);
  });

  it("are compared without capitals, spaces and the encoding of accents", () => {
    expect(normalizeName(" ŚNIADANIA ")).toBe("śniadania");
    expect(normalizeName("s\u0301niadania")).toBe("śniadania");
    expect(normalizeName("sad")).not.toBe(normalizeName("sąd"));
  });
});
