
export type FederationSigningAlgorithm = "Ed25519" | "ECDSA_P256_SHA256" | "RSA_PSS_SHA256";
export interface ProvisionedSigningKey { providerKeyRef: string; algorithm: FederationSigningAlgorithm; publicKeyPem: string; fingerprint: string; }
export interface FederationKmsProvider {
  readonly providerName: string;
  readonly productionReady: boolean;
  provision(input: { participantId: string; keyId: string; algorithm: FederationSigningAlgorithm }): Promise<ProvisionedSigningKey>;
  sign(input: { providerKeyRef: string; algorithm: FederationSigningAlgorithm; canonicalPayload: Buffer }): Promise<Buffer>;
  revoke(input: { providerKeyRef: string }): Promise<void>;
}

/** Fail-closed placeholder. It intentionally cannot sign or provision production keys. */
export class UnconfiguredFederationKmsProvider implements FederationKmsProvider {
  readonly providerName = "unconfigured";
  readonly productionReady = false;
  async provision(): Promise<ProvisionedSigningKey> { throw new Error("FEDERATION_KMS_NOT_CONFIGURED: configure and certify an external KMS/HSM provider before provisioning keys."); }
  async sign(): Promise<Buffer> { throw new Error("FEDERATION_KMS_NOT_CONFIGURED: production signing is disabled."); }
  async revoke(): Promise<void> { throw new Error("FEDERATION_KMS_NOT_CONFIGURED: provider-side key revocation is unavailable."); }
}

/** Adapter boundary for a real KMS/HSM implementation; no private key bytes cross this interface. */
export function getFederationKmsProvider(): FederationKmsProvider {
  const configured = process.env.FEDERATION_KMS_PROVIDER;
  if (!configured || configured === "unconfigured") return new UnconfiguredFederationKmsProvider();
  // Deliberately fail closed until a provider-specific adapter is installed and certified.
  throw new Error(`FEDERATION_KMS_ADAPTER_UNAVAILABLE: ${configured} is configured but no certified adapter is installed.`);
}
