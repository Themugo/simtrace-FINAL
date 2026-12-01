/**
 * Federated (Google / Apple) account resolution with account-linking protections.
 *
 * Rules:
 *  1. An existing link (provider + subject) always wins.
 *  2. An existing SIMTRACE account with the same email is linked ONLY when the identity
 *     provider asserts the email is verified, and the account is not already linked to a
 *     different federated subject. Otherwise the sign-in is refused (no silent takeover).
 *  3. A new account is created otherwise; the email is marked verified only if the
 *     provider says so.
 * Signing in with Google/Apple authenticates the ACCOUNT only. It is never treated as
 * device integrity evidence.
 */
export type FederatedProvider = "google" | "apple";

export interface FederatedIdentity { provider: FederatedProvider; subject: string; email?: string; emailVerified: boolean; name?: string }

export interface FederatedUserRecord { id: string; email?: string; authProvider?: string; providerId?: string; emailVerified?: boolean; role?: string; tokenVersion?: number }

export interface FederatedUserStore {
  findByProvider(provider: FederatedProvider, subject: string): Promise<FederatedUserRecord | null>;
  findByEmail(email: string): Promise<FederatedUserRecord | null>;
  link(userId: string, identity: FederatedIdentity): Promise<FederatedUserRecord>;
  create(identity: FederatedIdentity): Promise<FederatedUserRecord>;
}

export type FederatedResolution =
  | { outcome: "existing" | "linked" | "created"; user: FederatedUserRecord }
  | { outcome: "refused"; reason: "email_not_verified" | "account_linked_to_other_identity" | "email_missing" };

export async function resolveFederatedAccount(identity: FederatedIdentity, store: FederatedUserStore): Promise<FederatedResolution> {
  const linked = await store.findByProvider(identity.provider, identity.subject);
  if (linked) return { outcome: "existing", user: linked };
  const email = identity.email?.trim().toLowerCase();
  if (!email) return { outcome: "refused", reason: "email_missing" };
  const byEmail = await store.findByEmail(email);
  if (byEmail) {
    if (!identity.emailVerified) return { outcome: "refused", reason: "email_not_verified" };
    if (byEmail.providerId && !(byEmail.authProvider === identity.provider && byEmail.providerId === identity.subject)) {
      return { outcome: "refused", reason: "account_linked_to_other_identity" };
    }
    return { outcome: "linked", user: await store.link(byEmail.id, { ...identity, email }) };
  }
  return { outcome: "created", user: await store.create({ ...identity, email }) };
}
