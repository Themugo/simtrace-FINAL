/**
 * Signed upload of queued observations with retry/backoff (pure; transport injected).
 *
 * The transport performs an ES256-signed installation request (SIMTRACE-REQ-V1: timestamp,
 * nonce, body digest) to POST /recovery-network/observations. Integrity, identity and matching
 * are decided by the server; the app never reports whether anything matched.
 */
import type { ObservationQueue, UploadResult } from "./observationQueue";

export type UploadOutcome =
  | { kind: "idle" }
  | { kind: "offline" }
  | { kind: "backoff"; retryAt: number }
  | { kind: "uploaded"; accepted: number; duplicate: number; rejected: number; remaining: number }
  | { kind: "participation_ended"; code: string }
  | { kind: "suspended" }
  | { kind: "failed"; retryAt: number; reason: string };

export interface UploadTransport {
  isOnline(): Promise<boolean>;
  postObservations(scannerId: string, observations: unknown[]): Promise<{ results: UploadResult[] }>;
}

export interface BackoffState { failures: number; retryAt: number }

const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 6 * 3600 * 1000;

export function nextBackoff(state: BackoffState, nowMs: number, retryAfterMs?: number): BackoffState {
  const failures = state.failures + 1;
  const exponential = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.min(failures - 1, 12));
  // Deterministic half-jitter keeps tests stable while spreading retries across devices.
  const jitter = Math.floor(exponential / 2 * (((failures * 7919) % 1000) / 1000));
  const delay = Math.max(retryAfterMs ?? 0, Math.floor(exponential / 2) + jitter);
  return { failures, retryAt: nowMs + delay };
}

/**
 * Codes after which this phone must stop scanning and drop its queue until the user acts.
 * INSTALLATION_SIGNATURE_INVALID is deliberately NOT here: it also covers clock skew, so it
 * backs off instead (the server raises a risk signal on repeated failures).
 */
const ENDING_CODES = new Set(["SCANNER_REVOKED", "SCANNER_EXPIRED", "SCANNER_NOT_AUTHORIZED"]);

export async function flushObservations(input: {
  queue: ObservationQueue;
  scannerId: string;
  transport: UploadTransport;
  backoff: BackoffState;
  nowMs: number;
  maxBatches?: number;
}): Promise<{ outcome: UploadOutcome; backoff: BackoffState }> {
  const { queue, scannerId, transport, nowMs } = input;
  let backoff = input.backoff;
  if (backoff.retryAt > nowMs) return { outcome: { kind: "backoff", retryAt: backoff.retryAt }, backoff };
  if (!(await transport.isOnline())) return { outcome: { kind: "offline" }, backoff };

  const totals = { accepted: 0, duplicate: 0, rejected: 0 };
  let batches = 0;
  for (;;) {
    const batch = await queue.nextBatch(nowMs);
    if (!batch.length || batches >= (input.maxBatches ?? 5)) break;
    try {
      const { results } = await transport.postObservations(scannerId, batch);
      const applied = await queue.applyResults(Array.isArray(results) ? results : []);
      totals.accepted += applied.accepted; totals.duplicate += applied.duplicate; totals.rejected += applied.rejected;
      batches += 1;
      backoff = { failures: 0, retryAt: 0 };
      if (!results?.length) break; // defensive: never spin on a server that settles nothing
    } catch (error) {
      const status = (error as { response?: { status?: number; headers?: Record<string, string>; data?: { errorCode?: string } } }).response?.status;
      const code = (error as { response?: { data?: { errorCode?: string } } }).response?.data?.errorCode ?? "";
      if (code && ENDING_CODES.has(code)) { await queue.clear(); return { outcome: { kind: "participation_ended", code }, backoff: { failures: 0, retryAt: 0 } }; }
      if (code === "SCANNER_SUSPENDED" || status === 423) {
        backoff = nextBackoff(backoff, nowMs, 6 * 3600 * 1000);
        return { outcome: { kind: "suspended" }, backoff };
      }
      const retryAfterHeader = (error as { response?: { headers?: Record<string, string> } }).response?.headers?.["retry-after"];
      const retryAfterMs = retryAfterHeader && Number.isFinite(Number(retryAfterHeader)) ? Number(retryAfterHeader) * 1000 : undefined;
      backoff = nextBackoff(backoff, nowMs, retryAfterMs);
      return { outcome: { kind: "failed", retryAt: backoff.retryAt, reason: status ? `HTTP ${status}` : "network" }, backoff };
    }
  }
  if (!batches) return { outcome: { kind: "idle" }, backoff };
  return { outcome: { kind: "uploaded", ...totals, remaining: queue.size() }, backoff };
}
