import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client";

export * from "./devices";
export * from "./dish-image-runs";
export * from "./dish-images";
export * from "./errors";
export * from "./import-review";
export {
  type ClaimedImport,
  claimImport,
  ClaimLostError,
  completeImport,
  continueImport,
  createImport,
  failImport,
  getImport,
  type Import,
  type NewImport,
  releaseImport,
} from "./imports";
export * from "./labels";
export * from "./media";
export * from "./recipes";
export { suggest } from "./search";
export * from "./restoration";
export * from "./similar-recipes";
export * from "./timer-notifications";
export { type DatabaseClient, inTransaction, type Transaction } from "./transaction";

export interface Database {
  client: PrismaClient;
  /** Resolves when the database answers a query, and rejects when it does not. */
  ping(): Promise<void>;
  disconnect(): Promise<void>;
}

export interface DatabaseOptions {
  url: string;
  /** Called when an idle connection breaks, for example when the database restarts. */
  onConnectionError?: (error: Error) => void;
}

const CONNECTION_TIMEOUT_MS = 5_000;
const QUERY_TIMEOUT_MS = 15_000;

/** Creates the database client. It connects on the first query, not here. */
export function createDatabase({ url, onConnectionError }: DatabaseOptions): Database {
  const adapter = new PrismaPg(
    {
      connectionString: url,
      // One person uses the app, so a small pool is enough.
      max: 5,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
      query_timeout: QUERY_TIMEOUT_MS,
    },
    { onPoolError: (error) => onConnectionError?.(error) },
  );
  // Longer messages repeat the text of recipes, and errors are logged.
  const client = new PrismaClient({ adapter, errorFormat: "minimal" });

  return {
    client,
    async ping() {
      await client.$queryRaw`SELECT 1`;
    },
    async disconnect() {
      await client.$disconnect();
    },
  };
}
