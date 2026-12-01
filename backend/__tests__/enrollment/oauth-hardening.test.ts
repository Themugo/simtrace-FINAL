/**
 * Account authentication hardening (Google / Apple). MOCKED: Google token endpoint and
 * issuer JWKS are local fakes signed with test keys; no network calls.
 */
import crypto from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { verifyIdToken, IdTokenError } from "../../src/security/oidc.js";
import { resolveFederatedAccount, type FederatedUserStore, type FederatedUserRecord } from "../../src/security/federatedAccount.js";
import { createOAuthRouter } from "../../routes/oauth.js";

const kp = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...(kp.publicKey.export({ format: "jwk" }) as any), kid: "test-kid", alg: "RS256", use: "sig" };
const jwks = async () => ({ keys: [jwk] });

function idToken(claims: Record<string, unknown>, key = kp.privateKey, kid = "test-kid") {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const sig = crypto.sign("RSA-SHA256", Buffer.from(`${header}.${body}`), key).toString("base64url");
  return `${header}.${body}.${sig}`;
}
const now = () => Math.floor(Date.now() / 1000);
const base = { iss: "https://accounts.google.com", aud: "client-123", sub: "g-sub-1", email: "user@example.com", email_verified: true, nonce: "n-1" };
const expect_ = { issuers: ["https://accounts.google.com"], audiences: ["client-123"], jwksUrl: "x", nonce: "n-1" };

describe("OIDC ID-token verification", () => {
  it("accepts a valid token", async () => {
    const claims = await verifyIdToken(idToken({ ...base, exp: now() + 300, iat: now() }), expect_, jwks);
    expect(claims.sub).toBe("g-sub-1");
  });
  it.each([
    ["wrong issuer", { iss: "https://evil.example" }, "issuer_mismatch"],
    ["wrong audience", { aud: "other-client" }, "audience_mismatch"],
    ["expired", { exp: now() - 3600 }, "expired"],
    ["nonce mismatch", { nonce: "n-2" }, "nonce_mismatch"],
  ])("rejects %s", async (_l, override, reason) => {
    await expect(verifyIdToken(idToken({ ...base, exp: now() + 300, ...override }), expect_, jwks)).rejects.toMatchObject({ reason });
  });
  it("rejects a token signed by an unknown key and the 'none' algorithm", async () => {
    const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    await expect(verifyIdToken(idToken({ ...base, exp: now() + 300 }, other.privateKey), expect_, jwks)).rejects.toMatchObject({ reason: "signature_invalid" });
    const none = `${Buffer.from(JSON.stringify({ alg: "none", kid: "test-kid" })).toString("base64url")}.${Buffer.from(JSON.stringify({ ...base, exp: now() + 300 })).toString("base64url")}.`;
    await expect(verifyIdToken(none, expect_, jwks)).rejects.toBeInstanceOf(IdTokenError);
  });
});

class MemoryUsers implements FederatedUserStore {
  users: FederatedUserRecord[] = [];
  async findByProvider(provider: string, subject: string) { return this.users.find((u) => u.authProvider === provider && u.providerId === subject) ?? null; }
  async findByEmail(email: string) { return this.users.find((u) => u.email === email) ?? null; }
  async link(id: string, identity: any) { const u = this.users.find((x) => x.id === id)!; Object.assign(u, { authProvider: identity.provider, providerId: identity.subject, emailVerified: true }); return u; }
  async create(identity: any) { const u = { id: crypto.randomUUID(), email: identity.email, authProvider: identity.provider, providerId: identity.subject, emailVerified: identity.emailVerified, role: "user" }; this.users.push(u); return u; }
}

describe("Federated account linking protections", () => {
  it("does not link an existing account when the provider has not verified the email", async () => {
    const store = new MemoryUsers();
    store.users.push({ id: "u1", email: "victim@example.com", authProvider: "local" });
    const result = await resolveFederatedAccount({ provider: "google", subject: "attacker", email: "victim@example.com", emailVerified: false }, store);
    expect(result).toEqual({ outcome: "refused", reason: "email_not_verified" });
    expect(store.users[0].providerId).toBeUndefined();
  });
  it("links a verified email once, and refuses a second federated identity for the same account", async () => {
    const store = new MemoryUsers();
    store.users.push({ id: "u1", email: "user@example.com", authProvider: "local" });
    expect((await resolveFederatedAccount({ provider: "google", subject: "g1", email: "user@example.com", emailVerified: true }, store)).outcome).toBe("linked");
    expect((await resolveFederatedAccount({ provider: "google", subject: "g1", email: "user@example.com", emailVerified: true }, store)).outcome).toBe("existing");
    expect(await resolveFederatedAccount({ provider: "apple", subject: "a1", email: "user@example.com", emailVerified: true }, store)).toEqual({ outcome: "refused", reason: "account_linked_to_other_identity" });
  });
});

describe("Google OAuth web flow (MOCKED Google endpoints)", () => {
  const saved = { ...process.env };
  let store: MemoryUsers;
  let app: express.Express;
  let tokenResponse: Record<string, unknown>;
  beforeEach(() => {
    Object.assign(process.env, { GOOGLE_CLIENT_ID: "client-123", GOOGLE_CLIENT_SECRET: "secret", JWT_SECRET: "test-secret-key-0123456789", OAUTH_SUCCESS_REDIRECT: "https://app.simtrace.test/dashboard" });
    store = new MemoryUsers();
    app = express();
    app.use(express.json());
    app.use("/api/auth/oauth", createOAuthRouter({
      store, jwks,
      fetchImpl: (async () => ({ json: async () => tokenResponse })) as any,
      issueToken: async (user) => `session-for-${user._id}`,
    }));
  });
  afterEach(() => { process.env = { ...saved }; });

  async function begin() {
    const start = await request(app).get("/api/auth/oauth/google");
    expect(start.status).toBe(302);
    const location = new URL(start.headers.location);
    const cookie = String(start.headers["set-cookie"]).split(";")[0];
    expect(String(start.headers["set-cookie"])).toMatch(/HttpOnly; SameSite=Lax/);
    return { state: location.searchParams.get("state")!, nonce: location.searchParams.get("nonce")!, cookie };
  }

  it("completes sign-in, binds state to the browser cookie, and returns the session in the URL fragment", async () => {
    const { state, nonce, cookie } = await begin();
    tokenResponse = { id_token: idToken({ ...base, nonce, exp: now() + 300 }) };
    const done = await request(app).get(`/api/auth/oauth/google/callback?code=abc&state=${state}`).set("Cookie", cookie);
    expect(done.status).toBe(302);
    expect(done.headers.location).toMatch(/^https:\/\/app\.simtrace\.test\/dashboard#oauth_token=session-for-/);
    expect(done.headers.location).not.toContain("?token=");
  });

  it("rejects a callback without the browser-bound state cookie (login CSRF)", async () => {
    const { state, nonce } = await begin();
    tokenResponse = { id_token: idToken({ ...base, nonce, exp: now() + 300 }) };
    expect((await request(app).get(`/api/auth/oauth/google/callback?code=abc&state=${state}`)).status).toBe(400);
  });

  it("rejects an ID token whose nonce does not match the browser session", async () => {
    const { state, cookie } = await begin();
    tokenResponse = { id_token: idToken({ ...base, nonce: "attacker-nonce", exp: now() + 300 }) };
    expect((await request(app).get(`/api/auth/oauth/google/callback?code=abc&state=${state}`).set("Cookie", cookie)).status).toBe(401);
  });

  it("refuses to take over an existing account when Google has not verified the email", async () => {
    store.users.push({ id: "victim", email: "user@example.com", authProvider: "local" });
    const { state, nonce, cookie } = await begin();
    tokenResponse = { id_token: idToken({ ...base, nonce, email_verified: false, exp: now() + 300 }) };
    const done = await request(app).get(`/api/auth/oauth/google/callback?code=abc&state=${state}`).set("Cookie", cookie);
    expect(done.headers.location).toMatch(/oauth_error=email_not_verified/);
    expect(store.users[0].providerId).toBeUndefined();
  });

  it("is disabled (501) without configuration — no fallback secrets", async () => {
    delete process.env.JWT_SECRET;
    expect((await request(app).get("/api/auth/oauth/google")).status).toBe(501);
  });
});
