import { describe, expect, it } from "vitest";
import { z } from "zod";
import { errorResponseSchema, toErrorIssues } from "../src";

describe("errorResponseSchema", () => {
  it("rejects an unknown error code", () => {
    const body = { error: { code: "SOMETHING", message: "x", requestId: "1" } };
    expect(errorResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe("toErrorIssues", () => {
  it("joins nested paths with dots", () => {
    const schema = z.object({ steps: z.array(z.object({ text: z.string() })) });
    const result = schema.safeParse({ steps: [{ text: 1 }] });
    expect(toErrorIssues(result.error!)[0]?.path).toBe("steps.0.text");
  });
});
