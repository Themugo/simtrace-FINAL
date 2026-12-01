import { describe, expect, it } from "vitest";
import { validateProviderPaymentFacts } from "../src/commercial/paymentFacts.js";

describe("provider payment settlement facts", () => {
  const expected = {
    outcome: "succeeded" as const,
    expectedAmountMinor: 12500n,
    expectedCurrency: "KES",
    providerAmountMinor: 12500n,
    providerCurrency: "kes",
    providerTransactionId: "QWERTY12345",
  };

  it("accepts exact amount, currency and provider transaction evidence", () => {
    expect(validateProviderPaymentFacts(expected)).toEqual({ valid: true });
  });

  it("rejects a provider amount that differs from the payment attempt", () => {
    expect(validateProviderPaymentFacts({ ...expected, providerAmountMinor: 12499n })).toEqual({
      valid: false, code: "PROVIDER_AMOUNT_MISMATCH",
    });
  });

  it("rejects a provider currency mismatch", () => {
    expect(validateProviderPaymentFacts({ ...expected, providerCurrency: "USD" })).toEqual({
      valid: false, code: "PROVIDER_CURRENCY_MISMATCH",
    });
  });

  it("fails closed when amount, currency or transaction reference is absent", () => {
    expect(validateProviderPaymentFacts({ ...expected, providerAmountMinor: null })).toEqual({
      valid: false, code: "PROVIDER_SETTLEMENT_FACTS_MISSING",
    });
    expect(validateProviderPaymentFacts({ ...expected, providerCurrency: null })).toEqual({
      valid: false, code: "PROVIDER_SETTLEMENT_FACTS_MISSING",
    });
    expect(validateProviderPaymentFacts({ ...expected, providerTransactionId: null })).toEqual({
      valid: false, code: "PROVIDER_SETTLEMENT_FACTS_MISSING",
    });
  });

  it("does not require settlement facts for non-success events", () => {
    expect(validateProviderPaymentFacts({
      outcome: "pending", expectedAmountMinor: 12500n, expectedCurrency: "KES",
    })).toEqual({ valid: true });
  });
});
