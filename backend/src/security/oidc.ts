/**
 * OpenID Connect ID-token verification (Google, Apple) with Node's built-in crypto.
 * Verifies: JWS signature against the issuer's JWKS (RS256/ES256 only), `iss`, `aud`,
 * `exp`/`iat` with bounded skew, and the expected `nonce`. The JWKS fetcher is injectable
 * so verification logic can be tested without network access.
 */
import crypto from "node:crypto";

export interface Jwk { kid: string; kty: string; alg?: string; n?: string; e?: string; crv?: string; x?: string; y?: string; use?: string }
export type JwksFetcher = (url: string) => Promise<{ keys: Jwk[] }>;

export interface IdTokenExpectations {
  issuers: string[];
  audiences: string[];
  jwksUrl: string;
  /** Expected value of the `nonce` claim (already transformed, e.g. SHA-256 hex for Apple). */
  nonce: string;
  now?: Date;
  maxSkewSeconds?: number;
}

export class IdTokenError extends Error {
  constructor(readonly reason: string) { super(`ID token rejected: ${reason}`); }
}

const jwksCache = new Map<string, { keys: Jwk[]; fetchedAt: number }>();

export const defaultJwksFetcher: JwksFetcher = async (url) => {
  const cached = jwksCache.get(url);
  if (cached && Date.now() - cached.fetchedAt < 60 * 60 * 1000) return { keys: cached.keys };
  const response = await fetch(url);
  if (!response.ok) throw new IdTokenError("jwks_unavailable");
  const body = await response.json() as { keys?: Jwk[] };
  if (!Array.isArray(body.keys)) throw new IdTokenError("jwks_invalid");
  jwksCache.set(url, { keys: body.keys, fetchedAt: Date.now() });
  return { keys: body.keys };
};

function decodeSegment(segment: string): any {
  try { return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")); } catch { throw new IdTokenError("malformed"); }
}

export async function verifyIdToken(token: string, expected: IdTokenExpectations, fetchJwks: JwksFetcher = defaultJwksFetcher): Promise<Record<string, any>> {
  if (typeof token !== "string" || token.length > 8192) throw new IdTokenError("malformed");
  const parts = token.split(".");
  if (parts.length !== 3) throw new IdTokenError("malformed");
  const header = decodeSegment(parts[0]);
  const claims = decodeSegment(parts[1]);
  if (!["RS256", "ES256"].includes(header.alg)) throw new IdTokenError("algorithm_not_allowed");
  if (typeof header.kid !== "string") throw new IdTokenError("kid_missing");
  const { keys } = await fetchJwks(expected.jwksUrl);
  const jwk = keys.find((key) => key.kid === header.kid);
  if (!jwk) throw new IdTokenError("unknown_signing_key");
  let publicKey: crypto.KeyObject;
  try { publicKey = crypto.createPublicKey({ key: jwk as unknown as crypto.JsonWebKey, format: "jwk" }); } catch { throw new IdTokenError("jwk_invalid"); }
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`);
  const signature = Buffer.from(parts[2], "base64url");
  const valid = header.alg === "RS256"
    ? crypto.verify("RSA-SHA256", signed, publicKey, signature)
    : crypto.verify("sha256", signed, { key: publicKey, dsaEncoding: "ieee-p1363" }, signature);
  if (!valid) throw new IdTokenError("signature_invalid");
  const now = Math.floor((expected.now ?? new Date()).getTime() / 1000);
  const skew = expected.maxSkewSeconds ?? 60;
  if (!expected.issuers.includes(claims.iss)) throw new IdTokenError("issuer_mismatch");
  const audiences: string[] = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.some((aud) => expected.audiences.includes(aud))) throw new IdTokenError("audience_mismatch");
  if (typeof claims.exp !== "number" || claims.exp + skew < now) throw new IdTokenError("expired");
  if (typeof claims.iat === "number" && claims.iat - skew > now) throw new IdTokenError("issued_in_future");
  if (typeof claims.nonce !== "string" || claims.nonce.length !== expected.nonce.length ||
      !crypto.timingSafeEqual(Buffer.from(claims.nonce), Buffer.from(expected.nonce))) throw new IdTokenError("nonce_mismatch");
  if (typeof claims.sub !== "string" || claims.sub.length === 0) throw new IdTokenError("subject_missing");
  return claims;
}

/** Google and Apple encode email_verified as boolean or the strings "true"/"false". */
export function claimIsTrue(value: unknown): boolean {
  return value === true || value === "true";
}
