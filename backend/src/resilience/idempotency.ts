import { createHash } from "node:crypto";
import type { PoolClient } from "pg";

export interface IdempotencyRecord { key: string; fingerprint: string; status: "IN_PROGRESS" | "SUCCEEDED" | "FAILED"; response?: unknown; expiresAt?: Date; }
export function fingerprint(payload: unknown): string { return createHash("sha256").update(JSON.stringify(payload)).digest("hex"); }

export async function claimIdempotency(client: PoolClient, key: string, payload: unknown, ttlSeconds = 86400): Promise<{ claimed: boolean; existing?: IdempotencyRecord }> {
  const fp = fingerprint(payload);
  const result = await client.query(`
    INSERT INTO idempotency_keys (idempotency_key, request_fingerprint, status, expires_at)
    VALUES ($1, $2, 'IN_PROGRESS', now() + ($3::text || ' seconds')::interval)
    ON CONFLICT (idempotency_key) DO UPDATE SET idempotency_key = EXCLUDED.idempotency_key
    RETURNING idempotency_key, request_fingerprint, status, response, expires_at, (xmax = 0) AS inserted
  `, [key, fp, ttlSeconds]);
  const row = result.rows[0];
  if (row.inserted) return { claimed: true };
  if (row.request_fingerprint !== fp) throw new Error("Idempotency key was reused with a different request payload");
  return { claimed: false, existing: { key: row.idempotency_key, fingerprint: row.request_fingerprint, status: row.status, response: row.response, expiresAt: row.expires_at } };
}
export async function completeIdempotency(client: PoolClient, key: string, status: "SUCCEEDED" | "FAILED", response: unknown): Promise<void> {
  await client.query(`UPDATE idempotency_keys SET status = $2, response = $3::jsonb, completed_at = now() WHERE idempotency_key = $1`, [key, status, JSON.stringify(response)]);
}
