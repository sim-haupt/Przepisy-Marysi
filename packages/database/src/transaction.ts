import type { Prisma, PrismaClient } from "./generated/client";

export type Transaction = Prisma.TransactionClient;

/** The client itself, or a transaction that is already open. */
export type DatabaseClient = PrismaClient | Transaction;

const TRANSACTION_TIMEOUT_MS = 10_000;

/**
 * Runs `work` completely or not at all. Inside an open transaction it joins that one, so
 * functions of the access layer can be combined into a larger transaction.
 */
export function inTransaction<T>(
  db: DatabaseClient,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return isClient(db)
    ? db.$transaction(work, { timeout: TRANSACTION_TIMEOUT_MS })
    : work(db);
}

function isClient(db: DatabaseClient): db is PrismaClient {
  // Only the client can connect. A transaction does not have this method.
  return "$connect" in db && typeof db.$connect === "function";
}
