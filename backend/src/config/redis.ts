import { logger } from "./logger.js";

/**
 * Temporary process-local presence store.
 * This is deliberately NOT reported as a healthy Redis connection. A durable
 * Redis adapter must be introduced with connection/retry/timeout tests before
 * this service can claim persistence or cross-instance coordination.
 */
export class RedisService {
  private static isConnected = false;
  private static store = new Map<string, string>();

  public static async init(): Promise<void> {
    this.isConnected = false;
    logger.warn("[Redis] Durable Redis adapter is not configured; using process-local ephemeral storage.");
  }

  public static isHealthy(): boolean {
    return this.isConnected;
  }

  public static async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    this.store.set(key, value);
    if (ttlSeconds) {
      setTimeout(() => this.store.delete(key), ttlSeconds * 1000);
    }
  }

  public static async get(key: string): Promise<string | null> {
    return this.store.get(key) || null;
  }

  public static async del(key: string): Promise<void> {
    this.store.delete(key);
  }

  public static async keys(pattern: string): Promise<string[]> {
    const keys: string[] = [];
    for (const key of this.store.keys()) {
      if (key.includes(pattern.replace("*", ""))) {
        keys.push(key);
      }
    }
    return keys;
  }
}
