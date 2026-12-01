export function validateProviderPaymentFacts(input: {
  outcome: "succeeded" | "failed" | "pending";
  expectedAmountMinor: bigint;
  expectedCurrency: string;
  providerAmountMinor?: bigint | null;
  providerCurrency?: string | null;
  providerTransactionId?: string | null;
}) {
  if (input.outcome !== "succeeded") return { valid: true as const };
  if (input.providerAmountMinor == null || !input.providerCurrency?.trim() || !input.providerTransactionId?.trim()) {
    return { valid: false as const, code: "PROVIDER_SETTLEMENT_FACTS_MISSING" as const };
  }
  if (input.providerAmountMinor !== input.expectedAmountMinor) {
    return { valid: false as const, code: "PROVIDER_AMOUNT_MISMATCH" as const };
  }
  if (input.providerCurrency.toUpperCase() !== input.expectedCurrency.toUpperCase()) {
    return { valid: false as const, code: "PROVIDER_CURRENCY_MISMATCH" as const };
  }
  return { valid: true as const };
}
