/**
 * MongoDB multi-document transactions for recovery workflows.
 *
 * Transactions require a replica set or sharded cluster (MongoDB Atlas always qualifies; a
 * standalone mongod does not). `transactionSupport()` inspects the deployment once via `hello`.
 * When transactions are unavailable the caller's compensating path runs instead, and the
 * condition is logged so operators can see that atomicity is degraded.
 */
import mongoose from "mongoose";
import { logger } from "../../config/logger.js";

let cachedSupport: boolean | undefined;

export async function transactionSupport(connection: mongoose.Connection = mongoose.connection): Promise<boolean> {
  if (cachedSupport !== undefined) return cachedSupport;
  try {
    const hello = await connection.db!.admin().command({ hello: 1 });
    cachedSupport = Boolean(hello.setName) || hello.msg === "isdbgrid";
  } catch {
    cachedSupport = false;
  }
  if (!cachedSupport) logger.warn("[recovery] MongoDB deployment does not support transactions (standalone). Recovery workflows use compensating writes.");
  return cachedSupport;
}

/** Test hook. */
export function resetTransactionSupportCache(value?: boolean): void { cachedSupport = value; }

/**
 * Runs `work` inside a transaction when supported. `work` receives the session (or null when
 * transactions are unavailable and the caller must compensate on failure).
 */
export async function withRecoveryTransaction<T>(work: (session: mongoose.ClientSession | null) => Promise<T>): Promise<{ result: T; transactional: boolean }> {
  if (!(await transactionSupport())) return { result: await work(null), transactional: false };
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => { result = await work(session); }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    return { result, transactional: true };
  } finally {
    await session.endSession();
  }
}
