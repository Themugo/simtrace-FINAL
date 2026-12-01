import pg from "pg";
import { env } from "../config/environment.js";
import { logger } from "../config/logger.js";

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function getPostgresPool(): pg.Pool {
  if (!pool) {
    const connectionString = env.POSTGRES_URL;
    if (!connectionString) throw new Error("POSTGRES_URL is required for PostgreSQL mode; DATABASE_URL is reserved for the MongoDB connection");
    pool = new Pool({ connectionString, max: Number(process.env.PG_POOL_MAX || 20), idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000 });
    pool.on("error", (err) => logger.error(`[PostgreSQL] pool error: ${err.message}`));
  }
  return pool;
}

export async function connectPostgres(): Promise<void> {
  const client = await getPostgresPool().connect();
  try { await client.query("select 1"); logger.info("[PostgreSQL] Connected"); }
  finally { client.release(); }
}

export async function closePostgres(): Promise<void> {
  if (pool) { await pool.end(); pool = null; }
}

export function isPostgresConnected(): boolean { return pool !== null; }

export async function checkPostgresReadiness(): Promise<boolean> {
  try {
    await getPostgresPool().query("select 1");
    return true;
  } catch {
    return false;
  }
}
