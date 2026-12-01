/** Exact monetary helpers. Currency values are integer minor units; no binary-float money math. */
export function quantityToTenThousandths(quantity: number): bigint {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Quantity must be positive and finite");
  const fixed = quantity.toFixed(4);
  const [whole, fraction = ""] = fixed.split(".");
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, "0"));
}

export function calculateLineAmountMinor(unitAmountMinor: bigint, quantity: number): bigint {
  if (unitAmountMinor < 0n) throw new Error("Unit amount cannot be negative");
  const scaledQuantity = quantityToTenThousandths(quantity);
  return (unitAmountMinor * scaledQuantity + 5_000n) / 10_000n;
}

export function calculateProrationMinor(oldPriceMinor: bigint, newPriceMinor: bigint, remainingSeconds: bigint, periodSeconds: bigint): bigint {
  if (oldPriceMinor < 0n || newPriceMinor < 0n || remainingSeconds < 0n || periodSeconds <= 0n || remainingSeconds > periodSeconds) throw new Error("Invalid proration inputs");
  const difference = newPriceMinor - oldPriceMinor;
  const numerator = difference * remainingSeconds;
  const magnitude = numerator < 0n ? -numerator : numerator;
  const rounded = (magnitude + periodSeconds / 2n) / periodSeconds;
  return numerator < 0n ? -rounded : rounded;
}

export function assertRefundWithinCapturedAmount(capturedMinor: bigint, priorRefundsMinor: bigint, requestedMinor: bigint): void {
  if (capturedMinor <= 0n || priorRefundsMinor < 0n || requestedMinor <= 0n || priorRefundsMinor + requestedMinor > capturedMinor) {
    throw new Error("Refunds cannot exceed the verified captured amount");
  }
}

export function resolveCommercialEntitlement(input: {
  featureEnabled: boolean;
  subscriptionActive: boolean;
  accountActive: boolean;
  roleAllowed: boolean;
  consentValid: boolean;
  legalAuthorityValid: boolean;
  featureAvailable: boolean;
}): { allowed: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!input.featureEnabled) reasons.push("feature_not_in_plan");
  if (!input.subscriptionActive) reasons.push("subscription_not_active");
  if (!input.accountActive) reasons.push("account_not_active");
  if (!input.roleAllowed) reasons.push("role_permission_missing");
  if (!input.consentValid) reasons.push("consent_missing_or_invalid");
  if (!input.legalAuthorityValid) reasons.push("legal_authority_missing_or_invalid");
  if (!input.featureAvailable) reasons.push("feature_unavailable");
  return { allowed: reasons.length === 0, reasons };
}
