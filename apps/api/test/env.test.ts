import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/env";

const valid = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  WEB_ORIGIN: "https://przepisy.example",
  S3_ENDPOINT: "https://storage.example",
  S3_BUCKET: "przepisy",
  S3_ACCESS_KEY_ID: "id",
  S3_SECRET_ACCESS_KEY: "secret",
};

describe("loadEnv", () => {
  it("fills in safe defaults", () => {
    expect(loadEnv(valid)).toMatchObject({
      NODE_ENV: "production",
      PORT: 4000,
      WEB_ORIGIN: ["https://przepisy.example"],
      S3_FORCE_PATH_STYLE: false,
      MAX_PHOTO_MEGABYTES: 30,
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
    ["missing storage credentials", { S3_SECRET_ACCESS_KEY: undefined }],
    ["storage without HTTPS in production", { S3_ENDPOINT: "http://storage.example" }],
    ["a photo limit that is not a number", { MAX_PHOTO_MEGABYTES: "dużo" }],
    ["a wildcard web origin", { WEB_ORIGIN: "*" }],
    ["an owner without an email address", { ADMIN_EMAIL: "sim" }],
    ["a stand-in for Resend in production", { RESEND_BASE_URL: "http://localhost:4010" }],
    [
      "a stand-in for push services in production",
      { PUSH_TEST_ORIGIN: "http://localhost:4010" },
    ],
    ["a stand-in for OpenAI in production", { OPENAI_BASE_URL: "http://localhost:4010" }],
  ])("rejects %s", (_name, change) => {
    expect(() => loadEnv({ ...valid, ...change })).toThrow(Object.keys(change)[0]);
  });
});
