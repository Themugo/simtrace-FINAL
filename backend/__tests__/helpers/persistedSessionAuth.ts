/**
 * Test fixture for the persisted-session authentication contract enforced by
 * src/middleware/auth.middleware.ts. It does NOT bypass authentication: tokens
 * must still be valid JWTs signed with env.JWT_SECRET, carry a session id (sid),
 * and resolve to a live account whose role is read from the persisted record
 * (never from JWT claims). Only the persistence lookups are replaced so route
 * authorization can be exercised without a database.
 */
import jwt from "jsonwebtoken";
import { env } from "../../src/config/environment.js";

export type FixtureAccount = { _id: string; role: string; status?: string; tokenVersion?: number; email?: string };

export const fixtureAccounts = new Map<string, FixtureAccount>();

export function signSessionToken(account: FixtureAccount): string {
  fixtureAccounts.set(account._id, account);
  return jwt.sign({ userId: account._id, sid: `sid-${account._id}`, tokenVersion: account.tokenVersion ?? 0 }, env.JWT_SECRET, { expiresIn: "5m" });
}

export const userModelStub = {
  findById: (id: string) => ({ lean: async () => fixtureAccounts.get(String(id)) ?? null }),
};

export const userSessionStub = {
  findOneAndUpdate: async (query: { userId: string }) => (fixtureAccounts.has(String(query.userId)) ? { userId: query.userId } : null),
};
