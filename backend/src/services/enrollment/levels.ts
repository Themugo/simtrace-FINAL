/**
 * Server-side enrollment level evaluation (spec §4). Pure function over evidence that the
 * backend itself verified. Levels are cumulative and never derived from client claims.
 */
import type { EnrollmentLevel, EnrollmentTrack, Platform } from "./types.js";

export interface LevelEvidence {
  track: EnrollmentTrack;
  accountAuthenticated: boolean;
  installation: { status: string; hasActiveKey: boolean; platform: Platform } | null;
  enrollmentRecorded: boolean;
  deviceLinked: boolean;
  integrity: {
    supported: boolean;
    configured: boolean;
    latestOutcome: "verified" | "rejected" | "unavailable" | "not_configured" | null;
    fresh: boolean;
    verifiedAt?: Date;
  };
  identity: { capturedWithProvenance: number; authoritative: number; conflicts: number };
  openHighOrCriticalRisk: number;
  enterprise?: {
    organizationVerified: boolean;
    administratorAuthorized: boolean;
    channelApproved: boolean;
    managementEvidenceValid: boolean;
    assignmentActive: boolean;
    policyRecorded: boolean;
    compliance: "compliant" | "non_compliant" | "unknown";
  };
}

export interface Requirement { level: EnrollmentLevel; key: string; label: string; satisfied: boolean; detail?: string }
export interface LevelResult { level: EnrollmentLevel; requirements: Requirement[]; outstanding: Requirement[]; cappedBy?: string }

export function evaluateLevel(e: LevelEvidence): LevelResult {
  const installationActive = e.installation?.status === "active" && e.installation.hasActiveKey;
  const integrityDetail = !e.integrity.supported
    ? "Platform attestation is not available on this platform (web). Maximum consumer level is L1."
    : !e.integrity.configured
      ? "Platform attestation is not yet configured on the SIMTRACE server."
      : e.integrity.latestOutcome === "verified" && !e.integrity.fresh
        ? "The last verified attestation has expired. Request a fresh check."
        : e.integrity.latestOutcome && e.integrity.latestOutcome !== "verified"
          ? `Last attestation result: ${e.integrity.latestOutcome}.`
          : undefined;

  const requirements: Requirement[] = [
    { level: "L0", key: "account_authenticated", label: "Account authenticated", satisfied: e.accountAuthenticated },
    { level: "L0", key: "registration_initiated", label: "Device registration initiated", satisfied: Boolean(e.installation) },
    { level: "L1", key: "installation_key_registered", label: "Installation key generated on device and registered", satisfied: Boolean(installationActive) },
    { level: "L1", key: "enrollment_recorded", label: "Enrollment recorded and bound to your account", satisfied: e.enrollmentRecorded },
    { level: "L2", key: "integrity_verified", label: "Platform integrity verified by SIMTRACE server", satisfied: e.integrity.latestOutcome === "verified" && e.integrity.fresh, detail: integrityDetail },
    { level: "L3", key: "device_linked", label: "Linked to a registered SIMTRACE device record", satisfied: e.deviceLinked },
    { level: "L3", key: "identifier_provenance", label: "Physical identifier captured with recorded provenance", satisfied: e.identity.capturedWithProvenance > 0,
      detail: e.identity.capturedWithProvenance > 0 && e.identity.authoritative === 0 ? "Format validated — authoritative network verification unavailable." : undefined },
    { level: "L3", key: "identity_consistent", label: "No unresolved identity conflicts", satisfied: e.identity.conflicts === 0,
      detail: e.identity.conflicts > 0 ? `${e.identity.conflicts} conflicting identifier observation(s) require review.` : undefined },
  ];
  if (e.track === "enterprise") {
    const ent = e.enterprise;
    requirements.push(
      { level: "L4", key: "organization_verified", label: "Organisation identity verified", satisfied: Boolean(ent?.organizationVerified) },
      { level: "L4", key: "administrator_authorized", label: "Enrolled by an authorised organisation administrator", satisfied: Boolean(ent?.administratorAuthorized) },
      { level: "L4", key: "approved_channel", label: "Approved enterprise enrollment channel", satisfied: Boolean(ent?.channelApproved) },
      { level: "L4", key: "management_evidence", label: "Valid signed device-management evidence", satisfied: Boolean(ent?.managementEvidenceValid),
        detail: ent && !ent.managementEvidenceValid ? "Requires evidence from a configured MDM/EMM integration; administrator declarations alone are not sufficient." : undefined },
      { level: "L4", key: "assignment_recorded", label: "Device assignment recorded", satisfied: Boolean(ent?.assignmentActive) },
      { level: "L4", key: "policy_recorded", label: "Management policy recorded", satisfied: Boolean(ent?.policyRecorded) },
      { level: "L4", key: "compliance_verified", label: "Compliance verified against policy", satisfied: ent?.compliance === "compliant",
        detail: ent && ent.compliance !== "compliant" ? `Compliance status: ${ent.compliance}.` : undefined },
    );
  }

  const order: EnrollmentLevel[] = e.track === "enterprise" ? ["L0", "L1", "L2", "L3", "L4"] : ["L0", "L1", "L2", "L3"];
  let level: EnrollmentLevel | null = null;
  for (const candidate of order) {
    if (requirements.filter((r) => r.level === candidate).every((r) => r.satisfied)) level = candidate;
    else break;
  }
  let cappedBy: string | undefined;
  if (!level) level = "L0"; // registration not initiated: still identified at the account level
  if (e.installation && ["revoked", "compromised"].includes(e.installation.status)) { level = "L0"; cappedBy = `installation_${e.installation.status}`; }
  else if (e.openHighOrCriticalRisk > 0 && ["L2", "L3", "L4"].includes(level)) { level = "L1"; cappedBy = "open_security_event"; }

  return { level, requirements, outstanding: requirements.filter((r) => !r.satisfied), cappedBy };
}
