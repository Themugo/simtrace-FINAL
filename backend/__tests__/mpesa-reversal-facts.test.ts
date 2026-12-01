import { describe, expect, it } from "vitest";
import { validateMpesaReversalFacts } from "../src/commercial/mpesaReversalFacts.js";

const base = {
  resultCode: "0",
  callbackAmountKes: "250",
  expectedAmountMinor: 25_000n,
  callbackTransactionId: "QWE123ABC",
  expectedTransactionId: "QWE123ABC",
};

describe("M-Pesa reversal callback facts", () => {
  it("accepts only an exact successful amount and original receipt match", () => {
    expect(validateMpesaReversalFacts(base)).toEqual({ valid: true, code: "MPESA_REVERSAL_FACTS_VERIFIED" });
  });

  it("rejects a missing callback transaction identifier", () => {
    expect(validateMpesaReversalFacts({ ...base, callbackTransactionId: null })).toMatchObject({
      valid: false, code: "MPESA_REVERSAL_TRANSACTION_REFERENCE_MISSING",
    });
  });

  it("rejects a missing stored original transaction identifier", () => {
    expect(validateMpesaReversalFacts({ ...base, expectedTransactionId: null })).toMatchObject({
      valid: false, code: "MPESA_REVERSAL_TRANSACTION_REFERENCE_MISSING",
    });
  });

  it("rejects a different original receipt identifier", () => {
    expect(validateMpesaReversalFacts({ ...base, callbackTransactionId: "OTHER123" })).toMatchObject({
      valid: false, code: "MPESA_REVERSAL_TRANSACTION_REFERENCE_MISMATCH",
    });
  });

  it("rejects missing, fractional or mismatched amounts", () => {
    expect(validateMpesaReversalFacts({ ...base, callbackAmountKes: null })).toMatchObject({ valid: false });
    expect(validateMpesaReversalFacts({ ...base, callbackAmountKes: "250.50" })).toMatchObject({ valid: false });
    expect(validateMpesaReversalFacts({ ...base, callbackAmountKes: "249" })).toMatchObject({
      valid: false, code: "MPESA_REVERSAL_AMOUNT_MISMATCH",
    });
  });

  it("does not treat a non-success provider result as a completed reversal", () => {
    expect(validateMpesaReversalFacts({ ...base, resultCode: "1" })).toMatchObject({
      valid: false, code: "MPESA_REVERSAL_PROVIDER_NOT_SUCCESSFUL",
    });
  });

  it("rejects fractional-KES approved refund amounts", () => {
    expect(validateMpesaReversalFacts({ ...base, expectedAmountMinor: 25_050n })).toMatchObject({
      valid: false, code: "MPESA_REVERSAL_EXPECTED_AMOUNT_INVALID",
    });
  });
});
