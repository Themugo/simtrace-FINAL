import { getPostgresPool } from "../../db/postgres.js";

export abstract class RepositoryBase {
  protected pool() { return getPostgresPool(); }
  protected json(value: unknown) { return JSON.stringify(value ?? {}); }
  protected limit(value: number | undefined, fallback = 100, max = 500) { return Math.min(Math.max(value ?? fallback, 1), max); }
}
