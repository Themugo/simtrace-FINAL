/**
 * Institutional recovery-evidence sources (workstream H) — contracts only, fail-closed.
 *
 * Telecom, insurance and law-enforcement partners may in future contribute recovery evidence
 * (e.g. a network-observed IMEI on an active case, an insurer's verified claim status, an
 * authority's custody record). None is active. A source can be activated only when every gate
 * below is satisfied by reviewed, recorded evidence; until then any attempt to use it throws.
 * There is intentionally no API route, no default registry entry and no environment switch.
 */
import { AppError } from "../../utils/AppError.js";

export type InstitutionalSourceKind = "telecom_network_observation" | "insurer_claim_status" | "law_enforcement_custody";

/** What a partner would submit, once activated. All identifiers arrive keyed-hashed, never raw. */
export interface InstitutionalEvidenceContract {
  kind: InstitutionalSourceKind;
  partnerId: string;
  /** Canonical case the partner is authorised for (never a free search). */
  caseId: string;
  deviceIdentifierHash: string; // HMAC-SHA256 with the shared, per-partner key
  observedAt: string; // ISO 8601
  /** Telecom only: serving-cell area, never subscriber identity (IMSI/MSISDN are out of scope). */
  area?: { geohash: string; precisionM: number };
  /** Partner's own reference for audit; never shown to owners. */
  partnerReference: string;
  /** Detached signature over the canonical JSON with the partner's registered key. */
  signature: string;
}

export interface ActivationGates {
  partnerApprovalRef: string | null;          // signed partnership/data-sharing agreement
  legalAuthorityRef: string | null;           // lawful basis / DPIA / authority instrument
  credentialsProvisionedRef: string | null;   // partner key registered via key ceremony
  signedTestEvidenceRef: string | null;       // signed end-to-end test report in staging
  releaseApprovalRef: string | null;          // formal release approval (change record)
}

export interface InstitutionalSourceRecord { kind: InstitutionalSourceKind; partnerId: string; gates: ActivationGates }

/** Deliberately empty: activation is a reviewed code change plus recorded evidence, not configuration. */
export const INSTITUTIONAL_SOURCE_REGISTRY: readonly InstitutionalSourceRecord[] = Object.freeze([]);

export function missingGates(gates: ActivationGates): Array<keyof ActivationGates> {
  return (Object.keys(gates) as Array<keyof ActivationGates>).filter((gate) => !gates[gate] || !String(gates[gate]).trim());
}

export function isInstitutionalSourceActive(kind: InstitutionalSourceKind, partnerId: string, registry: readonly InstitutionalSourceRecord[] = INSTITUTIONAL_SOURCE_REGISTRY): boolean {
  const record = registry.find((entry) => entry.kind === kind && entry.partnerId === partnerId);
  return Boolean(record) && missingGates(record!.gates).length === 0;
}

export function assertInstitutionalSourceActive(kind: InstitutionalSourceKind, partnerId: string, registry: readonly InstitutionalSourceRecord[] = INSTITUTIONAL_SOURCE_REGISTRY): void {
  if (!isInstitutionalSourceActive(kind, partnerId, registry)) {
    throw new AppError("This institutional recovery source is not active. Activation requires partner approval, legal authority, credentials, signed test evidence and release approval.", 403, "INSTITUTIONAL_SOURCE_INACTIVE");
  }
}
