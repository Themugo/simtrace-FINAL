import { createHash, timingSafeEqual } from "node:crypto";
import { FederationResourceIdentity } from "../../models/federation/phase3Models.js";
import { FederationParticipant, DetectionResource } from "../../models/federation/federationModels.js";

export interface AuthenticatedFederationResource {
  identityId: string;
  participantId: string;
  resourceId: string;
  capabilities: string[];
  attestationStatus: string;
  fingerprint: string;
}

/** Verifies an mTLS peer certificate fingerprint against persisted, active resource identity. */
export async function authenticateMtlsFederationResource(input: { peerCertificateRaw?: Buffer; now?: Date; requiredCapability?: string }): Promise<AuthenticatedFederationResource> {
  const now = input.now || new Date();
  if (!input.peerCertificateRaw?.length) throw new Error("RESOURCE_MTLS_CERTIFICATE_REQUIRED");
  const fingerprint = createHash("sha256").update(input.peerCertificateRaw).digest("hex");
  const identity: any = await FederationResourceIdentity.findOne({ authMethod: "mtls", credentialFingerprint: fingerprint, status: "active", validFrom: { $lte: now }, expiresAt: { $gt: now } }).lean();
  if (!identity) throw new Error("RESOURCE_CREDENTIAL_NOT_ACTIVE");
  const [participant, resource]: any[] = await Promise.all([
    FederationParticipant.findOne({ _id: identity.participantId, status: "approved" }).select("_id organizationId ownerUserId participantType").lean(),
    DetectionResource.findOne({ _id: identity.resourceId, participantId: identity.participantId, status: { $in: ["approved", "operational"] } }).select("_id participantId organizationId ownerUserId capabilities").lean(),
  ]);
  if (!participant || !resource) throw new Error("RESOURCE_OR_PARTICIPANT_NOT_APPROVED");
  if (String(resource.organizationId || "") !== String(participant.organizationId || "") || String(resource.ownerUserId || "") !== String(participant.ownerUserId || "")) throw new Error("RESOURCE_TENANT_BINDING_MISMATCH");
  const capabilities = Array.isArray(identity.capabilities) ? identity.capabilities.map(String) : [];
  if (input.requiredCapability && !capabilities.includes(input.requiredCapability)) throw new Error("RESOURCE_CAPABILITY_NOT_GRANTED");
  if (identity.attestation?.status !== "hardware_attested") throw new Error("RESOURCE_HARDWARE_ATTESTATION_REQUIRED");
  if (!identity.attestation?.expiresAt || new Date(identity.attestation.expiresAt) <= now) throw new Error("RESOURCE_ATTESTATION_EXPIRED");
  await FederationResourceIdentity.updateOne({ _id: identity._id, status: "active" }, { $set: { lastAuthenticatedAt: now } });
  return { identityId: String(identity._id), participantId: String(identity.participantId), resourceId: String(identity.resourceId), capabilities, attestationStatus: String(identity.attestation?.status || "unverified"), fingerprint };
}

/** Constant-time comparison helper for provider attestation challenges. */
export function verifyChallengeResponse(expected: Buffer, supplied: Buffer): boolean {
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export interface HardwareAttestationVerifier {
  readonly provider: string;
  verify(input: { challenge: Buffer; evidence: Buffer; resourceRef: string }): Promise<{ verified: boolean; evidenceDigest: string; hardwareKeyFingerprint?: string; expiresAt?: Date; reasonCode?: string }>;
}

export class UnconfiguredHardwareAttestationVerifier implements HardwareAttestationVerifier {
  readonly provider = "unconfigured";
  async verify(): Promise<{ verified: false; evidenceDigest: string; reasonCode: string }> { throw new Error("HARDWARE_ATTESTATION_PROVIDER_NOT_CONFIGURED"); }
}
