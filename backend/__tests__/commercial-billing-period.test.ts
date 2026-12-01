import { describe, expect, it } from "vitest";
import { calculateNextBillingPeriodEnd } from "../src/commercial/billingPeriod.js";

describe("commercial billing period arithmetic", () => {
  it("clamps a month-end date to the last day of February", () => {
    expect(calculateNextBillingPeriodEnd(new Date("2027-01-31T10:00:00.000Z"), "monthly").toISOString())
      .toBe("2027-02-28T10:00:00.000Z");
  });

  it("preserves a leap-day anniversary by clamping in non-leap years", () => {
    expect(calculateNextBillingPeriodEnd(new Date("2028-02-29T10:00:00.000Z"), "yearly").toISOString())
      .toBe("2029-02-28T10:00:00.000Z");
  });

  it("supports multi-month intervals", () => {
    expect(calculateNextBillingPeriodEnd(new Date("2027-01-31T10:00:00.000Z"), "monthly", 2).toISOString())
      .toBe("2027-03-31T10:00:00.000Z");
  });

  it("rejects invalid interval counts", () => {
    expect(() => calculateNextBillingPeriodEnd(new Date(), "monthly", 0)).toThrow("Invalid billing period input");
  });
});
