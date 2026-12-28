import { expect, it } from "vitest";
import { createDatabase } from "../src";

// A successful query against a real PostgreSQL is covered by the end-to-end tests.
it("rejects a ping when nothing listens at the address", async () => {
  const database = createDatabase({ url: "postgresql://user:pass@127.0.0.1:1/none" });
  await expect(database.ping()).rejects.toThrow();
  await database.disconnect();
});
