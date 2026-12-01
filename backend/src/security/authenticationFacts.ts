export type PersistedAccountDecision =
  | { allowed: false; reason: "account_missing" | "account_disabled" | "token_revoked" }
  | { allowed: true; role: string; tokenVersion: number };

/**
 * Resolve authorization facts from the persisted account, never from JWT role
 * or status claims. This pure decision function is independently testable.
 */
export function evaluatePersistedAccount(
  account: unknown,
  presentedTokenVersion: unknown,
): PersistedAccountDecision {
  if (!account || typeof account !== "object") {
    return { allowed: false, reason: "account_missing" };
  }

  const persisted = account as Record<string, unknown>;
  const status = String(persisted.status ?? "").toLowerCase();
  if (
    persisted.disabled === true ||
    persisted.isActive === false ||
    ["disabled", "suspended", "deleted", "blocked"].includes(status)
  ) {
    return { allowed: false, reason: "account_disabled" };
  }

  const tokenVersion = typeof persisted.tokenVersion === "number" ? persisted.tokenVersion : 0;
  const tokenVersionFromJwt = typeof presentedTokenVersion === "number" ? presentedTokenVersion : 0;
  if (tokenVersion !== tokenVersionFromJwt) {
    return { allowed: false, reason: "token_revoked" };
  }

  return {
    allowed: true,
    role: typeof persisted.role === "string" ? persisted.role : "user",
    tokenVersion,
  };
}
