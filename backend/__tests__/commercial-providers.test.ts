import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { encryptWebhookEvidence, verifyStripeWebhook } from "../src/commercial/providers.js";

describe("commercial provider webhook security", () => {
  afterEach(() => {
    delete process.env.COMMERCIAL_WEBHOOK_ENCRYPTION_KEY;
  });

  it("accepts a valid Stripe HMAC over the exact raw body", () => {
    const secret = "whsec_unit_test_secret";
    const raw = Buffer.from(JSON.stringify({ id: "evt_unit_1", type: "payment_intent.succeeded" }));
    const timestamp = Math.floor(Date.now() / 1000);
    const digest = crypto.createHmac("sha256", secret).update(`${timestamp}.`).update(raw).digest("hex");
    const parsed = verifyStripeWebhook(raw, `t=${timestamp},v1=${digest}`, secret);
    expect(parsed.id).toBe("evt_unit_1");
  });

  it("rejects a modified raw body", () => {
    const secret = "whsec_unit_test_secret";
    const raw = Buffer.from('{"id":"evt_unit_1"}');
    const timestamp = Math.floor(Date.now() / 1000);
    const digest = crypto.createHmac("sha256", secret).update(`${timestamp}.`).update(raw).digest("hex");
    expect(() => verifyStripeWebhook(Buffer.from('{"id":"evt_unit_2"}'), `t=${timestamp},v1=${digest}`, secret)).toThrow();
  });

  it("rejects an expired Stripe webhook timestamp", () => {
    const secret = "whsec_unit_test_secret";
    const raw = Buffer.from('{"id":"evt_unit_1"}');
    const timestamp = Math.floor(Date.now() / 1000) - 900;
    const digest = crypto.createHmac("sha256", secret).update(`${timestamp}.`).update(raw).digest("hex");
    expect(() => verifyStripeWebhook(raw, `t=${timestamp},v1=${digest}`, secret)).toThrow(/outside tolerance/);
  });

  it("encrypts provider webhook evidence with a fresh AES-GCM nonce", () => {
    process.env.COMMERCIAL_WEBHOOK_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");
    const raw = Buffer.from('{"phone":"254700000000","amount":100}');
    const first = encryptWebhookEvidence(raw);
    const second = encryptWebhookEvidence(raw);
    expect(first.ciphertext).not.toContain(raw.toString());
    expect(first.nonce).not.toBe(second.nonce);
    expect(first.tag).toBeTruthy();
  });

  it("fails closed when webhook evidence encryption is not configured", () => {
    expect(() => encryptWebhookEvidence(Buffer.from("{}"))).toThrow(/not configured/);
  });
});
