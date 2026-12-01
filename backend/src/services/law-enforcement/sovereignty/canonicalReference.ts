import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type CanonicalRecordKind = "DEVICE" | "INCIDENT";
export type CanonicalResolutionStatus = "RESOLVED" | "STALE" | "REVOKED" | "WITHDRAWN" | "CORRECTED" | "UNAVAILABLE" | "NOT_FOUND" | "UNAUTHORIZED";

export interface CanonicalOpaqueReference {
  version: 1;
  kind: CanonicalRecordKind;
  reference: string;
  sourceSystem: string;
  sourceVersion: string;
  issuedAt: string;
  expiresAt: string;
  classification: "RESTRICTED";
  signature: string;
}

export interface CanonicalResolutionRequest {
  reference: CanonicalOpaqueReference;
  authorityId: string;
  caseId: string;
  officerId: string;
  assignmentId: string;
  purpose: string;
  requestedAttributes: string[];
  supervisorApprovalId?: string;
}

export interface CanonicalResolutionResult<T = Record<string, unknown>> {
  status: CanonicalResolutionStatus;
  attributes?: T;
  sourceVersion?: string;
  verifiedAt?: string;
  correlationId: string;
  reasonCode?: string;
}

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const allowedPurposes = new Set(["DEVICE_RECOVERY", "REPORTED_THEFT_INVESTIGATION", "OWNERSHIP_DISPUTE_INVESTIGATION", "DEVICE_FRAUD_INVESTIGATION"]);

function canonicalPayload(value: Omit<CanonicalOpaqueReference, "signature">): string {
  return [value.version, value.kind, value.reference, value.sourceSystem, value.sourceVersion, value.issuedAt, value.expiresAt, value.classification].join("\n");
}

export function issueCanonicalReference(input: {
  kind: CanonicalRecordKind; sourceSystem: string; sourceVersion: string;
  issuedAt?: Date; expiresAt: Date; signingSecret: string;
}): CanonicalOpaqueReference {
  if (!input.signingSecret || Buffer.byteLength(input.signingSecret) < 32) throw new Error("Canonical reference signing secret must contain at least 256 bits.");
  if (!/^[A-Za-z0-9._-]{2,80}$/.test(input.sourceSystem)) throw new Error("Invalid canonical source system identifier.");
  if (!input.sourceVersion || input.sourceVersion.length > 128) throw new Error("A bounded source version is required.");
  const issuedAt = input.issuedAt ?? new Date();
  if (input.expiresAt.getTime() <= issuedAt.getTime()) throw new Error("Canonical reference expiry must follow issue time.");
  const unsigned: Omit<CanonicalOpaqueReference, "signature"> = {
    version: 1, kind: input.kind, reference: randomBytes(32).toString("base64url"),
    sourceSystem: input.sourceSystem, sourceVersion: input.sourceVersion,
    issuedAt: issuedAt.toISOString(), expiresAt: input.expiresAt.toISOString(), classification: "RESTRICTED",
  };
  return { ...unsigned, signature: createHmac("sha256", input.signingSecret).update(canonicalPayload(unsigned)).digest("hex") };
}

export function verifyCanonicalReference(reference: CanonicalOpaqueReference, signingSecret: string, now = new Date()): boolean {
  if (!reference || reference.version !== 1 || !["DEVICE", "INCIDENT"].includes(reference.kind)) return false;
  if (!tokenPattern.test(reference.reference) || !digestPattern.test(reference.signature)) return false;
  if (!signingSecret || Buffer.byteLength(signingSecret) < 32) return false;
  const issued = Date.parse(reference.issuedAt); const expires = Date.parse(reference.expiresAt);
  if (!Number.isFinite(issued) || !Number.isFinite(expires) || issued > now.getTime() || expires <= now.getTime() || expires <= issued) return false;
  const { signature, ...unsigned } = reference;
  const expected = createHmac("sha256", signingSecret).update(canonicalPayload(unsigned)).digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function validateCanonicalResolutionRequest(request: CanonicalResolutionRequest): void {
  if (!request.authorityId || !request.caseId || !request.officerId || !request.assignmentId) throw new Error("Authority, case, officer and active assignment context are mandatory.");
  if (!allowedPurposes.has(request.purpose)) throw new Error("Canonical resolution purpose is not permitted.");
  if (!request.requestedAttributes.length || request.requestedAttributes.length > 12) throw new Error("Requested canonical attributes must be explicitly bounded.");
  const allowed = new Set(["make", "model", "category", "deviceStatus", "incidentClassification", "incidentStatus", "reportedAt", "sourceVersion"]);
  if (request.requestedAttributes.some((field) => !allowed.has(field))) throw new Error("Requested attributes exceed the canonical integration allowlist.");
}

/** Adapter contract; implementations must re-check current officer/case/assignment and source status on every call. */
export interface CanonicalRecordResolver {
  resolve<T = Record<string, unknown>>(request: CanonicalResolutionRequest): Promise<CanonicalResolutionResult<T>>;
}

export function canonicalResolutionFailure(status: Exclude<CanonicalResolutionStatus, "RESOLVED">, reasonCode: string): CanonicalResolutionResult {
  return { status, reasonCode, correlationId: randomBytes(16).toString("hex") };
}
