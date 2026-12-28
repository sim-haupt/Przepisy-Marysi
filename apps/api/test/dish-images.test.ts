import type { DishImageRecipe } from "@przepisy/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dishPrompt } from "../src/dish-images/prompt";
import { type FakeImageApi, refusedImage, startFakeImageApi } from "./fake-image-api";

const recipe: DishImageRecipe = {
  name: "Sernik babci Zosi",
  ingredientGroups: [
    { name: "Spód", ingredients: ["200 g herbatników", "100 g masła"] },
    { name: null, ingredients: ["1 kg twarogu"] },
    { name: "Pusta grupa", ingredients: [] },
  ],
  steps: ["Rozgnieść herbatniki.", "Piec 60 minut."],
  tips: ["Podawać z malinami."],
};

describe("the prompt", () => {
  it("contains everything that shows what the dish looks like", () => {
    const prompt = dishPrompt(recipe);
    expect(prompt).toContain("Recipe name: Sernik babci Zosi\n");
    expect(prompt).toContain(
      "Ingredients: \nSpód:\n- 200 g herbatników\n- 100 g masła\n- 1 kg twarogu\n",
    );
    expect(prompt).toContain("1. Rozgnieść herbatniki.\n2. Piec 60 minut.");
    expect(prompt).toContain("Additional tips: \n- Podawać z malinami.");
    expect(prompt).not.toContain("Pusta grupa");
    expect(prompt).not.toContain("{{");
  });

  it("keeps the words of the brief", () => {
    const prompt = dishPrompt(recipe);
    for (const words of [
      "Show the finished food in a warm, familiar Polish home kitchen.",
      "Do not introduce visible ingredients or garnishes unsupported by the recipe.",
      "Do not include text, labels, people or watermarks.",
      "sufficient space for a landscape 4:3 crop.",
    ]) {
      expect(prompt).toContain(words);
    }
  });

  it("does not fill in what looks like a placeholder inside a recipe", () => {
    const prompt = dishPrompt({ ...recipe, name: "{{steps}} $& $1" });
    expect(prompt).toContain("Recipe name: {{steps}} $& $1\n");
  });

  it("says when steps and tips are missing, and stays within the limit of OpenAI", () => {
    const short = dishPrompt({ ...recipe, steps: [], tips: [] });
    expect(short).toContain("Preparation method: not given");
    expect(short).toContain("Additional tips: none");
    const long = "Mieszać długo. ".repeat(600);
    const huge = dishPrompt({
      name: "x".repeat(200),
      ingredientGroups: [
        { name: null, ingredients: Array<string>(200).fill("mąka ".repeat(90)) },
      ],
      steps: Array<string>(20).fill(long),
      tips: Array<string>(20).fill(long),
    });
    expect(huge.length).toBeLessThan(32_000);
    expect(huge).toContain("Do not include text");
  });
});

describe("the request to OpenAI", () => {
  let api: FakeImageApi;
  beforeAll(async () => {
    api = await startFakeImageApi();
  });
  beforeEach(() => api.reset());
  afterAll(() => api.close());

  const job = { model: "m", quality: "low", prompt: "Sernik" };
  const paint = () => api.painter.paint(job, new AbortController().signal);

  it("asks for one opaque image in 4:3", async () => {
    const { file, usage } = await paint();
    expect(api.requests).toEqual([
      {
        ...job,
        size: "1600x1200",
        n: 1,
        background: "opaque",
        output_format: "jpeg",
        output_compression: 95,
      },
    ]);
    expect(file.subarray(0, 2).toString("hex")).toBe("ffd8");
    expect(usage).toEqual({ inputTokens: 300, outputTokens: 1500 });
  });

  it.each([
    [400, "moderation_blocked", "REFUSED"],
    [400, "content_policy_violation", "REFUSED"],
    [400, "billing_hard_limit_reached", "QUOTA_EXHAUSTED"],
    [429, "insufficient_quota", "QUOTA_EXHAUSTED"],
    [429, "rate_limit_exceeded", "SERVICE_UNAVAILABLE"],
    [500, "server_error", "SERVICE_UNAVAILABLE"],
    [401, "invalid_api_key", "NOT_CONFIGURED"],
    [400, "model_not_found", "NOT_CONFIGURED"],
    [400, "invalid_value", "REQUEST_REJECTED"],
  ])(
    "understands the failure %i %s, without its own attempts",
    async (status, code, as) => {
      api.onRequest = () => refusedImage(status, code);
      await expect(paint()).rejects.toMatchObject({ code: as });
      expect(api.requests).toHaveLength(1);
    },
  );

  it("refuses an answer without an image", async () => {
    api.onRequest = () => ({ status: 200, body: { created: 1, data: [] } });
    await expect(paint()).rejects.toMatchObject({ code: "RESULT_INVALID" });
  });
});
