import { describe, expect, it } from "vitest";
import { z } from "zod";
import { EnvValidationError, parseEnv } from "../src";

const schema = z.object({
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

describe("parseEnv", () => {
  it("returns typed values and applies defaults", () => {
    expect(parseEnv(schema, { DATABASE_URL: "postgresql://localhost/db" })).toEqual({
      PORT: 4000,
      DATABASE_URL: "postgresql://localhost/db",
    });
  });

  it("treats an empty value as missing", () => {
    const env = parseEnv(schema, { PORT: "", DATABASE_URL: "postgresql://localhost/db" });
    expect(env.PORT).toBe(4000);
    expect(() => parseEnv(schema, { DATABASE_URL: "" })).toThrow(EnvValidationError);
  });

  it("names every bad variable without revealing its value", () => {
    let message = "";
    try {
      parseEnv(schema, { PORT: "abc", DATABASE_URL: "mysql://user:hunter2@host/db" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("PORT");
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("hunter2");
  });
});
