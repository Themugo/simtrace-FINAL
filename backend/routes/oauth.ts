// routes/oauth.ts — "Continue with Google" (web redirect flow) and "Sign in with Apple"
// (native iOS identity-token flow).
//
// Security properties (hardened 2026-12-01, see docs/device-enrollment/E1 report D3–D6):
//  - OAuth `state` and OIDC `nonce` are bound to the browser via an HttpOnly, SameSite=Lax
//    cookie and verified on callback (login-CSRF protection).
//  - The Google ID token is verified (JWKS signature, iss, aud, exp, nonce); the email and
//    subject come from the verified token, not an unauthenticated profile call.
//  - Existing accounts are linked only when the provider asserts email_verified.
//  - The session token is returned in the URL fragment (never sent to servers or logged).
//  - No fallback secrets: endpoints are disabled when configuration is missing.
// Federated sign-in authenticates the ACCOUNT only; it is never device-integrity evidence.
import { Router, Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { User, Subscription } from "../db/index.js";
import { issueSessionToken } from "../middleware/auth.js";
import { verifyIdToken, claimIsTrue, IdTokenError, defaultJwksFetcher, type JwksFetcher } from "../src/security/oidc.js";
import { resolveFederatedAccount, type FederatedIdentity, type FederatedProvider, type FederatedUserStore } from "../src/security/federatedAccount.js";
import { AuthNonce } from "../src/models/authNonce.model.js";

const STATE_COOKIE = "simtrace_oauth";
const STATE_TTL_MS = 10 * 60 * 1000;

function env() {
  return {
    googleClientId: process.env.GOOGLE_CLIENT_ID,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
    googleRedirectUri: process.env.GOOGLE_REDIRECT_URI || `${process.env.BACKEND_URL || ""}/api/auth/oauth/google/callback`,
    successRedirect: process.env.OAUTH_SUCCESS_REDIRECT || `${process.env.FRONTEND_URL || ""}/dashboard`,
    appleAudiences: (process.env.APPLE_SIGNIN_AUDIENCES || process.env.APPLE_BUNDLE_ID || "").split(",").map((v) => v.trim()).filter(Boolean),
    secret: process.env.JWT_SECRET,
    production: process.env.NODE_ENV === "production",
  };
}

const googleConfigured = () => { const e = env(); return Boolean(e.googleClientId && e.googleClientSecret && e.secret && e.secret.length >= 16); };
const appleConfigured = () => { const e = env(); return e.appleAudiences.length > 0 && Boolean(e.secret); };

function hmac(value: string): string {
  return crypto.createHmac("sha256", env().secret!).update(`simtrace:oauth-state:v2:${value}`).digest("base64url");
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function cookieAttributes(maxAgeSeconds: number): string {
  return `Path=/api/auth/oauth; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${env().production ? "; Secure" : ""}`;
}

/** Store of federated users backed by the canonical User model. */
export const mongoFederatedStore: FederatedUserStore = {
  async findByProvider(provider, subject) {
    const user: any = await User.findOne({ authProvider: provider, providerId: subject }).lean();
    return user ? { id: String(user._id), email: user.email, authProvider: user.authProvider, providerId: user.providerId, emailVerified: user.emailVerified, role: user.role, tokenVersion: user.tokenVersion } : null;
  },
  async findByEmail(email) {
    const user: any = await User.findOne({ email }).lean();
    return user ? { id: String(user._id), email: user.email, authProvider: user.authProvider, providerId: user.providerId, emailVerified: user.emailVerified, role: user.role, tokenVersion: user.tokenVersion } : null;
  },
  async link(userId, identity) {
    const user: any = await User.findByIdAndUpdate(userId, { $set: { authProvider: identity.provider, providerId: identity.subject, emailVerified: true } }, { new: true }).lean();
    return { id: String(user._id), email: user.email, authProvider: user.authProvider, providerId: user.providerId, emailVerified: user.emailVerified, role: user.role, tokenVersion: user.tokenVersion };
  },
  async create(identity) {
    const user = await User.create({
      name: identity.name || identity.email!.split("@")[0], email: identity.email, role: "user",
      authProvider: identity.provider, providerId: identity.subject, emailVerified: identity.emailVerified,
    });
    await Subscription.create({ user: user._id, plan: "free", status: "active" });
    return { id: String(user._id), email: user.email, authProvider: identity.provider, providerId: identity.subject, emailVerified: identity.emailVerified, role: "user", tokenVersion: 0 };
  },
};

export interface OAuthRouterOptions {
  fetchImpl?: typeof fetch;
  jwks?: JwksFetcher;
  store?: FederatedUserStore;
  issueToken?: (user: { _id: string; role: string; email?: string; tokenVersion?: number }, req: Request) => Promise<string>;
}

export function createOAuthRouter(options: OAuthRouterOptions = {}): Router {
  const router = Router();
  const fetchImpl = options.fetchImpl ?? fetch;
  const jwks = options.jwks ?? defaultJwksFetcher;
  const store = options.store ?? mongoFederatedStore;
  const issue = options.issueToken ?? (async (user, req) => {
    const record = await User.findById(user._id);
    return issueSessionToken(record as any, req);
  });

  async function signIn(identity: FederatedIdentity, req: Request) {
    const resolution = await resolveFederatedAccount(identity, store);
    if (resolution.outcome === "refused") return { error: resolution.reason } as const;
    const token = await issue({ _id: resolution.user.id, role: resolution.user.role ?? "user", email: resolution.user.email, tokenVersion: resolution.user.tokenVersion }, req);
    return { token, outcome: resolution.outcome } as const;
  }

  // ── Google (web) ──────────────────────────────────────────────────────────
  router.get("/google", (_req: Request, res: Response) => {
    if (!googleConfigured()) return res.status(501).json({ error: "Google login is not configured." });
    const e = env();
    const state = crypto.randomBytes(24).toString("base64url");
    const nonce = crypto.randomBytes(24).toString("base64url");
    const issuedAt = Date.now();
    const payload = `${state}.${nonce}.${issuedAt}`;
    res.setHeader("Set-Cookie", `${STATE_COOKIE}=${encodeURIComponent(`${payload}.${hmac(payload)}`)}; ${cookieAttributes(STATE_TTL_MS / 1000)}`);
    const params = new URLSearchParams({
      client_id: e.googleClientId!, redirect_uri: e.googleRedirectUri, response_type: "code", scope: "openid email profile",
      state, nonce, access_type: "online", prompt: "select_account",
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  });

  router.get("/google/callback", async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!googleConfigured()) return res.status(501).json({ error: "Google login is not configured." });
      const e = env();
      res.setHeader("Set-Cookie", `${STATE_COOKIE}=; ${cookieAttributes(0)}`); // single use
      const { code, state } = req.query as { code?: string; state?: string };
      const cookie = readCookie(req, STATE_COOKIE);
      const [cState, cNonce, cIssued, cMac] = (cookie ?? "").split(".");
      const payload = `${cState}.${cNonce}.${cIssued}`;
      const macOk = Boolean(cMac) && cMac.length === hmac(payload).length && crypto.timingSafeEqual(Buffer.from(cMac), Buffer.from(hmac(payload)));
      const stateOk = macOk && typeof state === "string" && state.length === cState.length && crypto.timingSafeEqual(Buffer.from(state), Buffer.from(cState));
      if (!code || !stateOk || Date.now() - Number(cIssued) > STATE_TTL_MS) return res.status(400).json({ error: "Invalid or expired OAuth state." });

      const tokenRes = await fetchImpl("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code, client_id: e.googleClientId!, client_secret: e.googleClientSecret!, redirect_uri: e.googleRedirectUri, grant_type: "authorization_code" }),
      });
      const tokens = await tokenRes.json() as Record<string, unknown>;
      if (typeof tokens.id_token !== "string") return res.status(401).json({ error: "Google token exchange failed." });
      let claims: Record<string, any>;
      try {
        claims = await verifyIdToken(tokens.id_token, {
          issuers: ["https://accounts.google.com", "accounts.google.com"], audiences: [e.googleClientId!],
          jwksUrl: "https://www.googleapis.com/oauth2/v3/certs", nonce: cNonce,
        }, jwks);
      } catch (error) {
        if (error instanceof IdTokenError) return res.status(401).json({ error: "Google identity could not be verified." });
        throw error;
      }
      const result = await signIn({ provider: "google", subject: claims.sub, email: claims.email, emailVerified: claimIsTrue(claims.email_verified), name: claims.name }, req);
      const sep = e.successRedirect.includes("#") ? "&" : "#";
      if ("error" in result) return res.redirect(`${e.successRedirect}${sep}oauth_error=${encodeURIComponent(String(result.error))}`);
      // Fragment: never transmitted to servers, not in access logs or Referer headers.
      res.redirect(`${e.successRedirect}${sep}oauth_token=${encodeURIComponent(result.token)}`);
    } catch (err) {
      next(err);
    }
  });

  // ── Apple (native iOS) ────────────────────────────────────────────────────
  router.post("/apple/nonce", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      if (!appleConfigured()) return res.status(501).json({ error: "Sign in with Apple is not configured." });
      const raw = crypto.randomBytes(32).toString("base64url");
      const now = new Date();
      await AuthNonce.create({ _id: crypto.createHash("sha256").update(raw).digest("hex"), provider: "apple", createdAt: now, expiresAt: new Date(now.getTime() + STATE_TTL_MS) });
      // The client passes SHA-256(raw) to ASAuthorizationAppleIDRequest.nonce and returns raw here.
      res.status(201).json({ nonce: raw, expiresInSeconds: STATE_TTL_MS / 1000 });
    } catch (err) { next(err); }
  });

  router.post("/apple", async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!appleConfigured()) return res.status(501).json({ error: "Sign in with Apple is not configured." });
      const { identityToken, nonce, fullName } = (req.body ?? {}) as { identityToken?: string; nonce?: string; fullName?: string };
      if (typeof identityToken !== "string" || typeof nonce !== "string" || nonce.length < 20 || nonce.length > 100) return res.status(400).json({ error: "identityToken and nonce are required." });
      const hashed = crypto.createHash("sha256").update(nonce).digest("hex");
      const consumed = await AuthNonce.findOneAndDelete({ _id: hashed, provider: "apple", expiresAt: { $gt: new Date() } });
      if (!consumed) return res.status(401).json({ error: "Sign-in request expired. Try again." });
      let claims: Record<string, any>;
      try {
        claims = await verifyIdToken(identityToken, {
          issuers: ["https://appleid.apple.com"], audiences: env().appleAudiences, jwksUrl: "https://appleid.apple.com/auth/keys", nonce: hashed,
        }, jwks);
      } catch (error) {
        if (error instanceof IdTokenError) return res.status(401).json({ error: "Apple identity could not be verified." });
        throw error;
      }
      const result = await signIn({
        provider: "apple" as FederatedProvider, subject: claims.sub, email: claims.email, emailVerified: claimIsTrue(claims.email_verified),
        name: typeof fullName === "string" ? fullName.slice(0, 120) : undefined,
      }, req);
      if ("error" in result) return res.status(409).json({ error: "This Apple ID cannot be linked automatically. Sign in with your existing method first.", reason: result.error });
      res.json({ token: result.token, outcome: result.outcome });
    } catch (err) { next(err); }
  });

  // Lets clients know which providers to show.
  router.get("/providers", (_req: Request, res: Response) => {
    res.json({ google: googleConfigured(), apple: appleConfigured() });
  });

  return router;
}

export default createOAuthRouter();
