/**
 * Managed key protection for beacon secrets.
 *
 * Beacon secrets are stored only as AES-256-GCM envelopes under a key-encryption key (KEK).
 * The KEK is never read from source code or ordinary application configuration in
 * production: it must be mounted as a secret file (Render "Secret Files", Docker/Kubernetes
 * secrets, or a secrets-manager sidecar) referenced by RECOVERY_BEACON_KEK_FILE. A cloud KMS
 * adapter can implement the same interface; none is active in this release.
 *
 * The token-index key is derived from the KEK with HKDF and a distinct label, so a database
 * dump alone cannot resolve beacon tokens to devices.
 */
import crypto from "node:crypto";
import fs from "node:fs";

export interface WrappedSecret { ciphertext: string; iv: string; tag: string; kekId: string }

export interface BeaconKeyProvider {
  readonly kekId: string;
  wrap(secret: Buffer, associatedData: string): WrappedSecret;
  unwrap(wrapped: WrappedSecret, associatedData: string): Buffer;
  indexKey(): Buffer;
  scannerDigestKey(): Buffer;
}

export class KeyProviderUnavailableError extends Error {
  readonly code = "RECOVERY_KEY_PROVIDER_UNAVAILABLE";
}

export class EnvelopeKeyProvider implements BeaconKeyProvider {
  readonly kekId: string;
  private readonly derivedIndexKey: Buffer;
  private readonly derivedScannerKey: Buffer;

  constructor(private readonly kek: Buffer) {
    if (kek.length !== 32) throw new KeyProviderUnavailableError("The beacon key-encryption key must be 32 bytes.");
    this.kekId = `kek_${crypto.createHash("sha256").update(kek).digest("hex").slice(0, 16)}`;
    this.derivedIndexKey = Buffer.from(crypto.hkdfSync("sha256", kek, Buffer.alloc(0), "simtrace:beacon-token-index:v1", 32));
    this.derivedScannerKey = Buffer.from(crypto.hkdfSync("sha256", kek, Buffer.alloc(0), "simtrace:scanner-digest:v1", 32));
  }

  wrap(secret: Buffer, associatedData: string): WrappedSecret {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.kek, iv);
    cipher.setAAD(Buffer.from(associatedData, "utf8"));
    const ciphertext = Buffer.concat([cipher.update(secret), cipher.final()]);
    return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), kekId: this.kekId };
  }

  unwrap(wrapped: WrappedSecret, associatedData: string): Buffer {
    if (wrapped.kekId !== this.kekId) throw new KeyProviderUnavailableError("The beacon secret was wrapped under a different key-encryption key.");
    const decipher = crypto.createDecipheriv("aes-256-gcm", this.kek, Buffer.from(wrapped.iv, "base64"));
    decipher.setAAD(Buffer.from(associatedData, "utf8"));
    decipher.setAuthTag(Buffer.from(wrapped.tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(wrapped.ciphertext, "base64")), decipher.final()]);
  }

  indexKey(): Buffer { return this.derivedIndexKey; }
  scannerDigestKey(): Buffer { return this.derivedScannerKey; }
}

/**
 * Resolves the production key provider. Fails closed: when no KEK is available the recovery
 * network refuses to provision beacons or resolve sightings rather than using a weak key.
 *  - RECOVERY_BEACON_KEK_FILE: path to a mounted secret file containing 64 hex characters (required in production).
 *  - RECOVERY_BEACON_KEK: 64 hex characters, accepted only outside production (local development and tests).
 */
export function loadBeaconKeyProvider(env: NodeJS.ProcessEnv = process.env): BeaconKeyProvider {
  let hex: string | undefined;
  if (env.RECOVERY_BEACON_KEK_FILE) {
    try {
      hex = fs.readFileSync(env.RECOVERY_BEACON_KEK_FILE, "utf8").trim();
    } catch {
      throw new KeyProviderUnavailableError("RECOVERY_BEACON_KEK_FILE could not be read.");
    }
  } else if (env.NODE_ENV !== "production" && env.RECOVERY_BEACON_KEK) {
    hex = env.RECOVERY_BEACON_KEK.trim();
  }
  if (!hex) throw new KeyProviderUnavailableError("The recovery network key provider is not configured (RECOVERY_BEACON_KEK_FILE).");
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new KeyProviderUnavailableError("The beacon key-encryption key must be 64 hexadecimal characters.");
  return new EnvelopeKeyProvider(Buffer.from(hex, "hex"));
}
