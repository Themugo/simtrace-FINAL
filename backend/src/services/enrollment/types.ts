/** Domain types for SIMTRACE device enrollment and identity assurance. */

export type Platform = "android" | "ios" | "web";
export type EnrollmentTrack = "consumer" | "enterprise";
export type EnrollmentLevel = "L0" | "L1" | "L2" | "L3" | "L4";
export const LEVEL_ORDER: EnrollmentLevel[] = ["L0", "L1", "L2", "L3", "L4"];

/** Client-declared key storage. Recorded as a claim; only attestation can corroborate it. */
export type KeyStorageClaim =
  | "android_strongbox"
  | "android_tee_keystore"
  | "ios_secure_enclave"
  | "web_crypto_non_extractable"
  | "unknown";

export type InstallationStatus = "pending_key" | "active" | "suspended" | "revoked" | "compromised";

export interface InstallationKey {
  keyId: string;
  algorithm: "ES256";
  publicKeySpki: string;
  storageClaim: KeyStorageClaim;
  status: "active" | "retired" | "revoked";
  createdAt: Date;
  retiredAt?: Date;
  revokedAt?: Date;
  revocationReason?: string;
}

export interface InstallationDoc {
  _id: string; // SIMTRACE installation identifier (server-issued UUIDv4)
  userId: string;
  platform: Platform;
  appVersion: string;
  osVersion?: string;
  manufacturer?: string;
  model?: string;
  status: InstallationStatus;
  keys: InstallationKey[];
  activeKeyId?: string;
  deviceId?: string;
  enrollmentId?: string;
  appAttest?: {
    keyId: string;
    publicKeySpki: string;
    counter: number;
    environment: "production" | "development";
    attestedAt: Date;
    lastAssertionAt?: Date;
  };
  failedSignatureCount: number;
  restrictions: { sensitiveActionsBlocked: boolean; stepUpRequired: boolean; reason?: string; setAt?: Date };
  lastAuthenticatedAt?: Date;
  revokedAt?: Date;
  revokedBy?: string;
  revocationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type ChallengePurpose = "installation_registration" | "attestation" | "key_rotation" | "step_up";

export interface ChallengeDoc {
  _id: string;
  challengeHash: string; // sha256(challenge) — the raw challenge is never stored
  userId: string;
  installationId: string;
  purpose: ChallengePurpose;
  createdAt: Date;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface NonceDoc { _id: string; installationId: string; createdAt: Date; expiresAt: Date }

export type EnrollmentStatus = "in_progress" | "completed" | "suspended" | "revoked";

export interface EnrollmentDoc {
  _id: string;
  userId: string;
  installationId: string;
  deviceId?: string;
  track: EnrollmentTrack;
  level: EnrollmentLevel;
  levelComputedAt: Date;
  status: EnrollmentStatus;
  organizationId?: string;
  assignmentId?: string;
  levelHistory: Array<{ level: EnrollmentLevel; at: Date; reason: string }>;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface EnrollmentEventDoc {
  _id: string;
  installationId: string;
  sequence: number;
  enrollmentId?: string;
  userId?: string;
  organizationId?: string;
  type: string;
  actorId: string;
  occurredAt: Date;
  data: Record<string, unknown>;
  previousHash: string | null;
  hash: string;
}

export type AttestationProvider = "google_play_integrity" | "apple_app_attest";
export type AttestationOutcome = "verified" | "rejected" | "unavailable" | "not_configured";

export interface AttestationDoc {
  _id: string;
  installationId: string;
  userId: string;
  platform: Platform;
  provider: AttestationProvider;
  outcome: AttestationOutcome;
  reasons: string[];
  verdict: Record<string, unknown>;
  evidenceDigest?: string;
  challengeId?: string;
  verifiedAt: Date;
  expiresAt?: Date;
  createdAt: Date;
}

export const CAPABILITIES = [
  "camera", "location_foreground", "location_background", "bluetooth", "microphone", "notifications", "local_network",
] as const;
export type Capability = typeof CAPABILITIES[number];
export type PlatformSupport = "supported" | "unsupported" | "restricted_by_platform";
export type PermissionState = "not_requested" | "granted" | "denied" | "revoked" | "restricted" | "temporarily_unavailable";
export type ConsentState = "not_asked" | "given" | "withdrawn";

export interface CapabilityDoc {
  _id: string; // `${installationId}:${capability}`
  installationId: string;
  userId: string;
  capability: Capability;
  platformSupport: PlatformSupport;
  permissionState: PermissionState;
  consentState: ConsentState;
  purpose: string;
  requestedAt?: Date;
  changedAt: Date;
  lastUsedAt?: Date;
  availabilityReason?: string;
}

export interface PermissionHistoryDoc {
  _id: string;
  installationId: string;
  userId: string;
  capability: Capability;
  fromState: PermissionState | null;
  toState: PermissionState;
  fromConsent: ConsentState | null;
  toConsent: ConsentState;
  source: "client_report" | "user_withdrawal";
  occurredAt: Date;
}

export type RiskCategory = "informational" | "low" | "medium" | "high" | "critical";
export type RiskResolution = "open" | "acknowledged" | "resolved_benign" | "resolved_confirmed" | "dismissed";

export interface RiskEventDoc {
  _id: string;
  userId?: string;
  deviceId?: string;
  installationId?: string;
  organizationId?: string;
  type: string;
  evidenceSource: string;
  occurredAt: Date;
  category: RiskCategory;
  score: number;
  explanation: string;
  confidence: "low" | "medium" | "high";
  recommendedResponse: string;
  enforcementApplied: string[];
  resolutionState: RiskResolution;
  resolvedBy?: string;
  resolvedAt?: Date;
  resolutionNote?: string;
  auditRef: string;
  dedupeKey?: string;
}

export type OwnershipDeclaration = "organization_owned" | "employee_owned" | "third_party_leased";
export type ManagementChannel =
  | "android_enterprise_fully_managed"
  | "android_enterprise_work_profile"
  | "android_enterprise_corporate_work_profile"
  | "apple_ade_supervised"
  | "apple_mdm_device_enrollment"
  | "apple_mdm_user_enrollment";
export type AssignmentStatus =
  | "pending_management" | "active" | "returned" | "lost" | "stolen" | "decommissioned" | "management_revoked";

export interface AssignmentDoc {
  _id: string;
  organizationId: string;
  deviceId: string;
  enrollmentId?: string;
  installationId?: string;
  ownershipDeclaration: OwnershipDeclaration;
  managementChannel: ManagementChannel;
  assignedUserId?: string;
  assignmentStart: Date;
  assignmentEnd?: Date;
  status: AssignmentStatus;
  isCurrent: boolean;
  history: Array<{ action: string; at: Date; actorId: string; fromUserId?: string; toUserId?: string; fromStatus?: string; toStatus?: string; note?: string }>;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ManagementEvidenceDoc {
  _id: string;
  organizationId: string;
  deviceId: string;
  assignmentId: string;
  channel: ManagementChannel;
  source: "signed_provider_webhook" | "administrator_declaration";
  providerId?: string;
  signatureVerified: boolean;
  managed: boolean;
  complianceState: "compliant" | "non_compliant" | "unknown";
  externalDeviceRefHash?: string;
  observedAt: Date;
  receivedAt: Date;
  expiresAt: Date;
}

export interface PolicyDoc {
  _id: string; // organizationId
  organizationId: string;
  version: number;
  minAppVersion?: string;
  minOsVersion: { android?: string; ios?: string };
  requireIntegrity: boolean;
  allowedChannels: ManagementChannel[];
  exceptions: Array<{ id: string; deviceId: string; rule: string; reason: string; approvedBy: string; expiresAt: Date }>;
  updatedBy: string;
  updatedAt: Date;
}

/** Subset of the existing DeviceIdentifierObservation document used by enrollment. */
export interface IdentifierObservationDoc {
  _id: any;
  observationRef: string;
  deviceId?: any;
  identifierType: "imei1" | "imei2" | "serial_number";
  identifierHash: string;
  maskedValue: string;
  captureMethod: string;
  captureSource?: string;
  actorId: string;
  organizationId?: any;
  installationId?: string;
  provenanceAuthority: "user_supplied" | "os_reported" | "authoritative";
  capturedAt: Date;
  receivedAt: Date;
  validation: "valid" | "invalid" | "not_applicable";
  verificationStatus: "unverified" | "matched" | "conflict" | "unresolved" | "trusted_source";
  conflictDeviceIds?: any[];
  idempotencyKey: string;
}
