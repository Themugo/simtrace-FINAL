import crypto from "node:crypto";

/**
 * Provider-neutral interface. Implementations must execute inside the
 * authority-controlled environment and use authority-owned KMS/HSM keys.
 */
export interface AuthorityKeyProvider {
  encrypt(plaintext: Buffer, context: { purpose: string; keyVersion?: string }): Promise<{
    ciphertext: Buffer; nonce: Buffer; authTag: Buffer; keyVersion: string;
  }>;
  decrypt(envelope: {
    ciphertext: Buffer; nonce: Buffer; authTag: Buffer; keyVersion: string;
  }, context: { purpose: string }): Promise<Buffer>;
}

export interface AuthorityEncryptedEnvelope {
  algorithm: "AES-256-GCM";
  keyVersion: string;
  nonceBase64: string;
  authTagBase64: string;
  ciphertextBase64: string;
}

/** Uses an injected authority KMS implementation; no vendor-held key fallback. */
export async function encryptAuthorityData(
  provider: AuthorityKeyProvider,
  plaintext: Buffer,
  purpose: string,
): Promise<AuthorityEncryptedEnvelope> {
  if (!purpose || purpose.length > 120) throw new Error("A bounded encryption purpose is required.");
  const result = await provider.encrypt(plaintext, { purpose });
  if (result.nonce.length !== 12 || result.authTag.length !== 16 || !result.keyVersion) {
    throw new Error("Authority KMS returned an invalid AES-256-GCM envelope.");
  }
  return {
    algorithm: "AES-256-GCM",
    keyVersion: result.keyVersion,
    nonceBase64: result.nonce.toString("base64"),
    authTagBase64: result.authTag.toString("base64"),
    ciphertextBase64: result.ciphertext.toString("base64"),
  };
}

export async function decryptAuthorityData(
  provider: AuthorityKeyProvider,
  envelope: AuthorityEncryptedEnvelope,
  purpose: string,
): Promise<Buffer> {
  if (envelope.algorithm !== "AES-256-GCM") throw new Error("Unsupported authority encryption algorithm.");
  return provider.decrypt({
    ciphertext: Buffer.from(envelope.ciphertextBase64, "base64"),
    nonce: Buffer.from(envelope.nonceBase64, "base64"),
    authTag: Buffer.from(envelope.authTagBase64, "base64"),
    keyVersion: envelope.keyVersion,
  }, { purpose });
}

/** Test-only key provider. Never use this class in production deployments. */
export class InMemoryTestKeyProvider implements AuthorityKeyProvider {
  private readonly key = crypto.randomBytes(32);
  async encrypt(plaintext: Buffer) {
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.key, nonce);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return { ciphertext, nonce, authTag: cipher.getAuthTag(), keyVersion: "TEST-ONLY" };
  }
  async decrypt(envelope: { ciphertext: Buffer; nonce: Buffer; authTag: Buffer }) {
    const decipher = crypto.createDecipheriv("aes-256-gcm", this.key, envelope.nonce);
    decipher.setAuthTag(envelope.authTag);
    return Buffer.concat([decipher.update(envelope.ciphertext), decipher.final()]);
  }
}
