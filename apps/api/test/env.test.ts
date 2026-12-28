import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/env";

const valid = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  WEB_ORIGIN: "https://przepisy.example",
};

describe("loadEnv", () => {
  it("fills in safe defaults", () => {
    expect(loadEnv(valid)).toMatchObject({
      NODE_ENV: "production",
      PORT: 4000,
      WEB_ORIGIN: ["https://przepisy.example"],
    });
  });

  it("accepts several web origins", () => {
    const env = loadEnv({
      ...valid,
      NODE_ENV: "development",
      WEB_ORIGIN: "http://localhost:3000, https://a.example",
    });
    expect(env.WEB_ORIGIN).toEqual(["http://localhost:3000", "https://a.example"]);
  });

  it.each([
    ["a missing database address", { DATABASE_URL: undefined }],
    ["a database that is not PostgreSQL", { DATABASE_URL: "mysql://localhost/db" }],
    ["a port out of range", { PORT: "70000" }],
    ["a web origin with a trailing slash", { WEB_ORIGIN: "https://a.example/" }],
    ["a web origin without HTTPS in production", { WEB_ORIGIN: "http://a.example" }],
    ["a wildcard web origin", { WEB_ORIGIN: "*" }],
  ])("rejects %s", (_name, change) => {
    expect(() => loadEnv({ ...valid, ...change })).toThrow(Object.keys(change)[0]);
  });
});
