export interface RetryPolicy { maxAttempts: number; baseDelayMs: number; maxDelayMs: number; jitter: number; }
export const DEFAULT_RETRY_POLICY: RetryPolicy = { maxAttempts: 5, baseDelayMs: 250, maxDelayMs: 30_000, jitter: 0.2 };
export function retryDelay(attempt: number, policy = DEFAULT_RETRY_POLICY): number {
  const exponential = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** Math.max(0, attempt - 1));
  const spread = exponential * policy.jitter;
  return Math.max(0, Math.round(exponential - spread + Math.random() * spread * 2));
}
export async function withRetry<T>(operation: (attempt: number) => Promise<T>, policy = DEFAULT_RETRY_POLICY): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= policy.maxAttempts; attempt += 1) {
    try { return await operation(attempt); } catch (error) {
      lastError = error;
      if (attempt >= policy.maxAttempts) break;
      await new Promise(resolve => setTimeout(resolve, retryDelay(attempt, policy)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
