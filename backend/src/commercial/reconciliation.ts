export type SettlementMatchStatus = "matched" | "amount_mismatch" | "currency_mismatch";

/** Compares provider settlement evidence without converting money through Number. */
export function classifySettlementMatch(input: {
  expectedMinor: bigint | string | number;
  expectedCurrency: string;
  observedMinor: bigint | string | number;
  observedCurrency: string;
}): SettlementMatchStatus {
  const expected = BigInt(input.expectedMinor);
  const observed = BigInt(input.observedMinor);
  if (expected < 0n || observed < 0n) throw new Error("Settlement amounts cannot be negative");
  if (input.expectedCurrency.trim().toUpperCase() !== input.observedCurrency.trim().toUpperCase()) {
    return "currency_mismatch";
  }
  return expected === observed ? "matched" : "amount_mismatch";
}
