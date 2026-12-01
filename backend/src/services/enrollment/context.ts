/** Dependency container, configuration and cross-cutting helpers (ledger, audit) for enrollment. */
import crypto from "node:crypto";
import { computeAuditHash } from "../../security/audit-integrity.js";
import { AppError } from "../../utils/AppError.js";
import { DuplicateKeyError, type DocCollection } from "./store.js";
import type {
  AssignmentDoc, AttestationDoc, CapabilityDoc, ChallengeDoc, EnrollmentDoc, EnrollmentEventDoc, IdentifierObservationDoc,
  InstallationDoc, ManagementEvidenceDoc, NonceDoc, PermissionHistoryDoc, PolicyDoc, RiskEventDoc,
} from "./types.js";
import type { PlayIntegrityVerifier } from "./attestation/playIntegrity.js";
import type { AppAttestVerifier } from "./attestation/appAttest.js";

// ── Ports to existing SIMTRACE systems ──────────────────────────────────────

export interface CanonicalDeviceSummary {
  id: string;
  ownerId: string | null;
  status: string;
  make?: string;
  model?: string;
  deviceName?: string;
  ownershipVerificationStatus?: string;
}

/** The single canonical device registry (Mongo `devices`). Enrollment never creates a parallel registry. */
export interface CanonicalDevicePort {
  findByIdentifierHash(imeiHash: string): Promise<CanonicalDeviceSummary | null>;
  getById(id: string): Promise<CanonicalDeviceSummary | null>;
  /** Creates the canonical record through the shared registration service. Throws AppError 409 on conflict. */
  register(input: {
    imei: string; ownerId: string | null; actorId: string; make?: string; model?: string; deviceName?: string;
    source: "web" | "mobile" | "admin"; method: string;
  }): Promise<CanonicalDeviceSummary>;
}

export interface OrganizationSummary { id: string; name: string; verified: boolean; active: boolean }
export interface MembershipSummary { role: string; status: string; permissions: string[] }

export interface OrganizationDirectory {
  getOrganization(organizationId: string): Promise<OrganizationSummary | null>;
  getMembership(organizationId: string, userId: string): Promise<MembershipSummary | null>;
  /** Organisations where the user holds an active membership (any role). */
  listMemberships(userId: string): Promise<Array<{ organizationId: string } & MembershipSummary>>;
}

export interface AuditEntry {
  actorId: string;
  action: string;
  resourceId: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}
export interface AuditPort { write(entry: AuditEntry): Promise<string> }

export interface NotificationPort {
  notify(input: { userId: string; type: string; title: string; body: string; data?: Record<string, string> }): Promise<void>;
}

// ── Configuration ───────────────────────────────────────────────────────────

export interface EnrollmentConfig {
  challengeTtlSeconds: number;
  clockSkewSeconds: number;
  maxFailedSignatures: number;
  maxActiveInstallationsPerUser: number;
  attestationValiditySeconds: number;
  stepUpMaxSessionAgeSeconds: number;
  playIntegrity: {
    packageName?: string;
    serviceAccountJson?: string;
    allowedCertificateSha256: string[];
    requireLicensed: boolean;
    maxTokenAgeSeconds: number;
  };
  appAttest: {
    teamId?: string;
    bundleId?: string;
    rootCaPem?: string;
    allowDevelopmentEnvironment: boolean;
  };
  /** providerId → HMAC secret for signed enterprise-management evidence webhooks. */
  managementWebhookSecrets: Record<string, string>;
  managementEvidenceValiditySeconds: number;
  /** Authoritative IMEI provider integration. None is configured in this release. */
  imeiProvider: { configured: false } | { configured: true; name: string };
}

function list(value: string | undefined): string[] {
  return (value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
}

export function loadEnrollmentConfig(env: NodeJS.ProcessEnv = process.env): EnrollmentConfig {
  const secrets: Record<string, string> = {};
  for (const entry of list(env.ENTERPRISE_MANAGEMENT_WEBHOOK_SECRETS)) {
    const [provider, ...rest] = entry.split(":");
    const secret = rest.join(":");
    if (/^[a-z0-9_-]{2,40}$/.test(provider) && secret.length >= 32) secrets[provider] = secret;
  }
  return {
    challengeTtlSeconds: 300,
    clockSkewSeconds: 300,
    maxFailedSignatures: 5,
    maxActiveInstallationsPerUser: 10,
    attestationValiditySeconds: Number(env.ATTESTATION_VALIDITY_SECONDS ?? 7 * 24 * 3600),
    stepUpMaxSessionAgeSeconds: 600,
    playIntegrity: {
      packageName: env.PLAY_INTEGRITY_PACKAGE_NAME || undefined,
      serviceAccountJson: env.PLAY_INTEGRITY_SERVICE_ACCOUNT_JSON || undefined,
      allowedCertificateSha256: list(env.PLAY_INTEGRITY_ALLOWED_CERT_SHA256).map((value) => value.replace(/:/g, "").toUpperCase()),
      requireLicensed: env.PLAY_INTEGRITY_REQUIRE_LICENSED === "true",
      maxTokenAgeSeconds: 300,
    },
    appAttest: {
      teamId: env.APPLE_TEAM_ID || undefined,
      bundleId: env.APPLE_BUNDLE_ID || undefined,
      rootCaPem: env.APPLE_APP_ATTEST_ROOT_CA_PEM || undefined,
      allowDevelopmentEnvironment: env.APP_ATTEST_ALLOW_DEVELOPMENT === "true" && env.NODE_ENV !== "production",
    },
    managementWebhookSecrets: secrets,
    managementEvidenceValiditySeconds: 7 * 24 * 3600,
    imeiProvider: { configured: false },
  };
}

// ── Container ───────────────────────────────────────────────────────────────

export interface EnrollmentDeps {
  installations: DocCollection<InstallationDoc>;
  challenges: DocCollection<ChallengeDoc>;
  nonces: DocCollection<NonceDoc>;
  enrollments: DocCollection<EnrollmentDoc>;
  events: DocCollection<EnrollmentEventDoc>;
  attestations: DocCollection<AttestationDoc>;
  capabilities: DocCollection<CapabilityDoc>;
  permissionHistory: DocCollection<PermissionHistoryDoc>;
  riskEvents: DocCollection<RiskEventDoc>;
  assignments: DocCollection<AssignmentDoc>;
  managementEvidence: DocCollection<ManagementEvidenceDoc>;
  policies: DocCollection<PolicyDoc>;
  identifierObservations: DocCollection<IdentifierObservationDoc>;
  devices: CanonicalDevicePort;
  organizations: OrganizationDirectory;
  audit: AuditPort;
  notifications: NotificationPort;
  playIntegrity: PlayIntegrityVerifier;
  appAttest: AppAttestVerifier;
  config: EnrollmentConfig;
  clock: () => Date;
}

export interface Actor { userId: string; role: string; ipAddress?: string; userAgent?: string; sessionIssuedAt?: Date }

export const newId = (): string => crypto.randomUUID();

export function isPlatformAdmin(actor: Actor): boolean {
  return actor.role === "admin" || actor.role === "super_admin";
}

// ── Append-only hash-chained event ledger ───────────────────────────────────

function stableJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as object).sort().map((key) => `${JSON.stringify(key)}:${stableJson((value as any)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

function eventHash(event: Omit<EnrollmentEventDoc, "hash" | "_id">): string {
  return computeAuditHash({
    organizationId: event.organizationId ?? null,
    actorUserId: event.actorId,
    action: event.type,
    resourceType: "device_installation",
    resourceId: event.installationId,
    occurredAt: new Date(event.occurredAt).toISOString(),
    ipAddress: null,
    userAgent: null,
    requestId: null,
    metadata: stableJson({ sequence: event.sequence, enrollmentId: event.enrollmentId ?? null, userId: event.userId ?? null, data: event.data }),
    previousHash: event.previousHash,
  });
}

export async function appendEvent(deps: EnrollmentDeps, input: {
  installationId: string; type: string; actorId: string; enrollmentId?: string; userId?: string; organizationId?: string; data?: Record<string, unknown>;
}): Promise<EnrollmentEventDoc> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const last = await deps.events.findOne({ installationId: input.installationId }, { sort: { sequence: -1 } });
    const base = {
      installationId: input.installationId,
      sequence: last ? last.sequence + 1 : 0,
      enrollmentId: input.enrollmentId,
      userId: input.userId,
      organizationId: input.organizationId,
      type: input.type,
      actorId: input.actorId,
      occurredAt: deps.clock(),
      data: input.data ?? {},
      previousHash: last ? last.hash : null,
    };
    try {
      return await deps.events.insertOne({ _id: newId(), ...base, hash: eventHash(base) });
    } catch (error) {
      if (error instanceof DuplicateKeyError) continue; // concurrent append: re-read tail and retry
      throw error;
    }
  }
  throw new AppError("The enrollment event ledger is busy. Retry the operation.", 503, "ENROLLMENT_LEDGER_CONTENTION");
}

export async function verifyLedger(deps: EnrollmentDeps, installationId: string): Promise<{ valid: boolean; length: number; brokenAt?: number }> {
  const events = await deps.events.find({ installationId }, { sort: { sequence: 1 } });
  let previous: string | null = null;
  for (const [index, event] of events.entries()) {
    const { _id: _ignored, hash, ...rest } = event;
    if (event.sequence !== index || event.previousHash !== previous || eventHash(rest) !== hash) {
      return { valid: false, length: events.length, brokenAt: index };
    }
    previous = hash;
  }
  return { valid: true, length: events.length };
}

export async function audit(deps: EnrollmentDeps, actor: Actor, action: string, resourceId: string, metadata: Record<string, unknown> = {}): Promise<string> {
  try {
    return await deps.audit.write({ actorId: actor.userId, action, resourceId, ipAddress: actor.ipAddress, userAgent: actor.userAgent, metadata });
  } catch {
    throw new AppError("The operation could not be fully audited. Check the enrollment state before retrying.", 503, "ENROLLMENT_AUDIT_UNAVAILABLE");
  }
}
