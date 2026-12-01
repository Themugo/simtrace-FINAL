import { createHmac, timingSafeEqual } from "node:crypto";

export interface VerifiedWebhookEnvelope { timestamp: number; signature: string; rawBody: Buffer; secret: string; now?: number; toleranceSeconds?: number; }

/** Signature format: sha256=<hex HMAC(secret, `${timestamp}.${rawBody}`)>; verifies raw bytes before JSON parsing. */
export function verifyFederationWebhook(input: VerifiedWebhookEnvelope): { valid: true; timestamp: number } {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const tolerance = Math.max(30, Math.min(600, input.toleranceSeconds ?? 300));
  if (!Number.isSafeInteger(input.timestamp) || Math.abs(now - input.timestamp) > tolerance) throw new Error("WEBHOOK_TIMESTAMP_OUTSIDE_TOLERANCE");
  if (!input.secret || !input.rawBody?.length || input.rawBody.length > 1_048_576) throw new Error("WEBHOOK_INPUT_INVALID");
  const supplied = input.signature.startsWith("sha256=") ? input.signature.slice(7) : "";
  if (!/^[a-f0-9]{64}$/i.test(supplied)) throw new Error("WEBHOOK_SIGNATURE_INVALID");
  const expected = createHmac("sha256", input.secret).update(String(input.timestamp)).update(".").update(input.rawBody).digest();
  const actual = Buffer.from(supplied, "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error("WEBHOOK_SIGNATURE_INVALID");
  return { valid: true, timestamp: input.timestamp };
}

export function signFederationWebhook(input: { timestamp: number; rawBody: Buffer; secret: string }): string {
  if (!input.secret || !input.rawBody?.length) throw new Error("WEBHOOK_INPUT_INVALID");
  return `sha256=${createHmac("sha256", input.secret).update(String(input.timestamp)).update(".").update(input.rawBody).digest("hex")}`;
}
