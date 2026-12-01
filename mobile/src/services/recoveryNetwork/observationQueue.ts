/**
 * Offline queue of beacon observations waiting for a signed upload (pure; storage injected).
 *
 * Privacy and abuse bounds:
 *  - bounded size (oldest dropped first) and bounded age: observations older than the server's
 *    acceptance window are discarded locally, never uploaded late;
 *  - the same token is recorded at most once per DEDUPE_WINDOW_MS (a parked phone near a
 *    beacon must not flood the network or reveal dwell time at high resolution);
 *  - the queue is cleared when participation ends; the storage adapter encrypts at rest.
 */
export interface QueuedObservation {
  eventRef: string;
  token: string;
  observedAt: string;
  latitude?: number;
  longitude?: number;
  horizontalAccuracyM?: number;
  rssiDbm?: number;
  locationIsMock?: boolean;
}

export interface UploadResult { eventRef: string; status: "accepted" | "duplicate" | "rejected"; code?: string }

export interface QueueStorage {
  load(): Promise<string | null>;
  save(serialised: string): Promise<void>;
  clear(): Promise<void>;
}

export const QUEUE_LIMITS = {
  maxItems: 500,
  /** Server accepts observations up to 24 h old; keep a margin for clock skew and upload time. */
  maxAgeMs: 23 * 3600 * 1000,
  dedupeWindowMs: 5 * 60 * 1000,
  batchSize: 50,
};

export class ObservationQueue {
  private items: QueuedObservation[] = [];
  private loaded = false;

  constructor(private readonly storage: QueueStorage, private readonly limits = QUEUE_LIMITS) {}

  async load(): Promise<void> {
    if (this.loaded) return;
    try {
      const raw = await this.storage.load();
      const parsed = raw ? JSON.parse(raw) : [];
      this.items = Array.isArray(parsed) ? parsed.filter(isObservation) : [];
    } catch {
      this.items = []; // unreadable (e.g. key rotated after reinstall): start empty, never crash
    }
    this.loaded = true;
  }

  size(): number { return this.items.length; }
  snapshot(): QueuedObservation[] { return this.items.map((item) => ({ ...item })); }

  /** Returns false when the observation was deduplicated or invalid. */
  async add(observation: QueuedObservation, nowMs: number): Promise<boolean> {
    await this.load();
    if (!isObservation(observation)) return false;
    const observedMs = Date.parse(observation.observedAt);
    if (nowMs - observedMs > this.limits.maxAgeMs) return false;
    const recent = this.items.some((item) => item.token === observation.token && Math.abs(Date.parse(item.observedAt) - observedMs) < this.limits.dedupeWindowMs);
    if (recent) return false;
    this.items.push(observation);
    this.prune(nowMs);
    await this.persist();
    return true;
  }

  /** Oldest-first batch that is still inside the acceptance window. */
  async nextBatch(nowMs: number): Promise<QueuedObservation[]> {
    await this.load();
    if (this.prune(nowMs)) await this.persist();
    return this.items.slice(0, this.limits.batchSize).map((item) => ({ ...item }));
  }

  /** Every per-item server verdict is final: accepted and duplicate are done, rejected is never retried. */
  async applyResults(results: UploadResult[]): Promise<{ accepted: number; duplicate: number; rejected: number }> {
    await this.load();
    const settled = new Set(results.map((result) => result.eventRef));
    const before = this.items.length;
    this.items = this.items.filter((item) => !settled.has(item.eventRef));
    if (this.items.length !== before) await this.persist();
    return {
      accepted: results.filter((r) => r.status === "accepted").length,
      duplicate: results.filter((r) => r.status === "duplicate").length,
      rejected: results.filter((r) => r.status === "rejected").length,
    };
  }

  async clear(): Promise<void> {
    this.items = [];
    this.loaded = true;
    await this.storage.clear();
  }

  private prune(nowMs: number): boolean {
    const before = this.items.length;
    this.items = this.items
      .filter((item) => nowMs - Date.parse(item.observedAt) <= this.limits.maxAgeMs)
      .sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
    if (this.items.length > this.limits.maxItems) this.items = this.items.slice(this.items.length - this.limits.maxItems);
    return this.items.length !== before;
  }

  private async persist(): Promise<void> {
    await this.storage.save(JSON.stringify(this.items));
  }
}

function isObservation(value: unknown): value is QueuedObservation {
  const o = value as QueuedObservation;
  return Boolean(o) && typeof o.eventRef === "string" && /^[A-Za-z0-9_-]{8,100}$/.test(o.eventRef)
    && typeof o.token === "string" && /^[0-9a-f]{32}$/.test(o.token)
    && typeof o.observedAt === "string" && Number.isFinite(Date.parse(o.observedAt));
}
