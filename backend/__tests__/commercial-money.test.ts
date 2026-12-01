import { describe, expect, it } from "vitest";
import { assertRefundWithinCapturedAmount, calculateLineAmountMinor, calculateProrationMinor, resolveCommercialEntitlement } from "../src/commercial/money.js";

describe("commercial exact-money helpers", () => {
  it("calculates fractional invoice quantities in minor units without float drift", () => {
    expect(calculateLineAmountMinor(199n, 1.5)).toBe(299n);
    expect(calculateLineAmountMinor(100n, 0.3333)).toBe(33n);
  });
  it("calculates positive and negative proration with half-up rounding", () => {
    expect(calculateProrationMinor(1000n, 2000n, 15n, 30n)).toBe(500n);
    expect(calculateProrationMinor(2000n, 1000n, 15n, 30n)).toBe(-500n);
  });
  it("rejects cumulative refunds above captured amount", () => {
    expect(() => assertRefundWithinCapturedAmount(1000n, 700n, 301n)).toThrow();
    expect(() => assertRefundWithinCapturedAmount(1000n, 700n, 300n)).not.toThrow();
  });
  it("fails entitlement closed when consent or legal authority is absent", () => {
    const result = resolveCommercialEntitlement({featureEnabled:true,subscriptionActive:true,accountActive:true,roleAllowed:true,consentValid:false,legalAuthorityValid:true,featureAvailable:true});
    expect(result.allowed).toBe(false);
    expect(result.reasons).toContain("consent_missing_or_invalid");
  });
});
