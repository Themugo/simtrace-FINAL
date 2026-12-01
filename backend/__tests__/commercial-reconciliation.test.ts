import { describe, expect, it } from "vitest";
import { classifySettlementMatch } from "../src/commercial/reconciliation.js";

describe("commercial settlement reconciliation", () => {
  it("matches exact integer minor-unit amounts and currency", () => {
    expect(classifySettlementMatch({
      expectedMinor: "15000000000000001",
      expectedCurrency: "KES",
      observedMinor: 15000000000000001n,
      observedCurrency: "kes",
    })).toBe("matched");
  });

  it("flags amount mismatches without floating-point conversion", () => {
    expect(classifySettlementMatch({
      expectedMinor: 10001n,
      expectedCurrency: "KES",
      observedMinor: 10000n,
      observedCurrency: "KES",
    })).toBe("amount_mismatch");
  });

  it("flags currency mismatches before accepting amount equality", () => {
    expect(classifySettlementMatch({
      expectedMinor: 1000n,
      expectedCurrency: "KES",
      observedMinor: 1000n,
      observedCurrency: "USD",
    })).toBe("currency_mismatch");
  });

  it("rejects negative settlement amounts", () => {
    expect(() => classifySettlementMatch({
      expectedMinor: -1n,
      expectedCurrency: "KES",
      observedMinor: 1n,
      observedCurrency: "KES",
    })).toThrow("Settlement amounts cannot be negative");
  });
});
