export type MpesaReversalFactsInput = {
  resultCode: unknown;
  callbackAmountKes: unknown;
  expectedAmountMinor: bigint;
  callbackTransactionId: unknown;
  expectedTransactionId: unknown;
};

/**
 * Daraja reversal callbacks are correlated with the approved refund and original
 * M-Pesa receipt. A success result is not sufficient unless both the exact amount
 * and the original transaction identifier are present and match.
 */
export function validateMpesaReversalFacts(input: MpesaReversalFactsInput) {
  if (String(input.resultCode ?? "") !== "0") {
    return { valid: false as const, code: "MPESA_REVERSAL_PROVIDER_NOT_SUCCESSFUL" as const };
  }

  if (input.expectedAmountMinor <= 0n || input.expectedAmountMinor % 100n !== 0n) {
    return { valid: false as const, code: "MPESA_REVERSAL_EXPECTED_AMOUNT_INVALID" as const };
  }

  const amountText = input.callbackAmountKes == null ? "" : String(input.callbackAmountKes).trim();
  if (!/^\d{1,12}(?:\.0+)?$/.test(amountText)) {
    return { valid: false as const, code: "MPESA_REVERSAL_AMOUNT_MISSING_OR_INVALID" as const };
  }

  const callbackAmountKes = BigInt(amountText.split(".")[0]);
  if (callbackAmountKes * 100n !== input.expectedAmountMinor) {
    return { valid: false as const, code: "MPESA_REVERSAL_AMOUNT_MISMATCH" as const };
  }

  const callbackTransactionId = typeof input.callbackTransactionId === "string"
    ? input.callbackTransactionId.trim()
    : "";
  const expectedTransactionId = typeof input.expectedTransactionId === "string"
    ? input.expectedTransactionId.trim()
    : "";
  if (!callbackTransactionId || !expectedTransactionId) {
    return { valid: false as const, code: "MPESA_REVERSAL_TRANSACTION_REFERENCE_MISSING" as const };
  }
  if (callbackTransactionId !== expectedTransactionId) {
    return { valid: false as const, code: "MPESA_REVERSAL_TRANSACTION_REFERENCE_MISMATCH" as const };
  }

  return { valid: true as const, code: "MPESA_REVERSAL_FACTS_VERIFIED" as const };
}
