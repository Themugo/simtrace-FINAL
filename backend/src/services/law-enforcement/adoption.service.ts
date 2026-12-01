import crypto from "node:crypto";
import mongoose from "mongoose";
import fs from "node:fs";
import { GovernmentAdoption, GovernanceEvent, type AdoptionState } from "../../models/lawEnforcementGovernance.model.js";

export interface SignedAdoptionArtifact {
  payload: {
    schemaVersion: "1"; authorityId: string; authorityName: string; countryCode: string; jurisdictionCode: string;
    responsibleBody: string; legalMandateReference: string; instrumentReference: string; instrumentSha256: string;
    issuer: string; signerKeyId: string; signatureAlgorithm: "Ed25519" | "RSA-SHA256"; nonce: string;
    issuedAt: string; expiresAt: string; policyVersion: string;
    approvals: Array<{ approvalId: string; actorId: string; role: "LEGAL_VERIFIER" | "SECURITY_APPROVER" | "PRODUCTION_AUTHORIZER"; decision: "APPROVE"; approvedAt: string; evidenceDigest: string }>;
  };
  signature: string;
  approvalSignatures: Array<{ approvalId: string; keyId: string; signature: string; algorithm: "Ed25519" | "RSA-SHA256" }>;
}

const canonical = (value: unknown): string => JSON.stringify(value);
const digest = (value: string): string => crypto.createHash("sha256").update(value).digest("hex");

export function verifySignedAdoptionArtifact(artifact: SignedAdoptionArtifact, publicKeyPath: string, now = new Date()) {
  if (!artifact || !artifact.payload || typeof artifact.signature !== "string" || !Array.isArray(artifact.approvalSignatures)) throw new Error("Malformed adoption artifact");
  const p = artifact.payload;
  if (p.schemaVersion !== "1" || !p.authorityId || !p.authorityName || !p.countryCode || !p.jurisdictionCode || !p.responsibleBody || !p.legalMandateReference || !p.instrumentReference || !p.signerKeyId || !/^[A-Za-z0-9_-]{22,128}$/.test(p.nonce) || !/^[a-f0-9]{64}$/.test(p.instrumentSha256) || !["Ed25519", "RSA-SHA256"].includes(p.signatureAlgorithm)) throw new Error("Adoption artifact fields are incomplete");
  if (!fs.existsSync(publicKeyPath)) throw new Error("Government verification public key is not provisioned");
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(p.signerKeyId)) throw new Error("Invalid government signer key identifier");
  const provisionedKeyId = process.env.GOVERNMENT_ADOPTION_PUBLIC_KEY_ID;
  if (!provisionedKeyId || provisionedKeyId !== p.signerKeyId) throw new Error("Government signer key identifier does not match the provisioned trust anchor");
  const publicKey = crypto.createPublicKey(fs.readFileSync(publicKeyPath, "utf8"));
  const data = Buffer.from(canonical(p));
  const signature = Buffer.from(artifact.signature, "base64");
  const algorithm = p.signatureAlgorithm === "Ed25519" ? null : "RSA-SHA256";
  if (!crypto.verify(algorithm, data, publicKey, signature)) throw new Error("Government adoption signature verification failed");
  const issuedAt = new Date(p.issuedAt); const expiresAt = new Date(p.expiresAt);
  if (!Number.isFinite(issuedAt.getTime()) || !Number.isFinite(expiresAt.getTime()) || issuedAt > now || expiresAt <= now || expiresAt <= issuedAt) throw new Error("Adoption artifact is not currently valid");
  const approvals = p.approvals || [];
  const required = ["LEGAL_VERIFIER", "SECURITY_APPROVER", "PRODUCTION_AUTHORIZER"];
  const actors = new Set(approvals.map(a => a.actorId));
  const roles = new Set<string>(approvals.map(a => a.role));
  if (required.some(role => !roles.has(role)) || actors.size !== approvals.length || approvals.some(a => a.decision !== "APPROVE" || !a.actorId || !/^[a-f0-9]{64}$/.test(a.evidenceDigest))) throw new Error("Independent legal, security and production approvals are incomplete");
  const approvalKeyDirectory = process.env.GOVERNMENT_APPROVAL_KEYS_DIR;
  if (!approvalKeyDirectory) throw new Error("Independent government approval public-key directory is not provisioned");
  const verifiedApprovalIds = new Set<string>();
  const approvalKeyIds = new Set<string>();
  for (const approval of approvals) {
    const proof = artifact.approvalSignatures.find(item => item.approvalId === approval.approvalId);
    if (!proof || !/^[A-Za-z0-9._-]{1,100}$/.test(proof.keyId) || !["Ed25519", "RSA-SHA256"].includes(proof.algorithm)) throw new Error("An independent approval signature is missing or malformed");
    if (approvalKeyIds.has(proof.keyId) || proof.keyId === p.signerKeyId) throw new Error("Independent approvals must use distinct keys from the government issuer key");
    approvalKeyIds.add(proof.keyId);
    const keyPath = `${approvalKeyDirectory}/${proof.keyId}.pem`;
    if (!fs.existsSync(keyPath)) throw new Error(`Approval public key is not provisioned: ${proof.keyId}`);
    const approvalKey = crypto.createPublicKey(fs.readFileSync(keyPath, "utf8"));
    const approvalData = Buffer.from(canonical(approval));
    const approvalSignature = Buffer.from(proof.signature, "base64");
    if (!crypto.verify(proof.algorithm === "Ed25519" ? null : "RSA-SHA256", approvalData, approvalKey, approvalSignature)) throw new Error(`Independent approval signature verification failed: ${proof.approvalId}`);
    verifiedApprovalIds.add(proof.approvalId);
  }
  if (verifiedApprovalIds.size !== approvals.length || artifact.approvalSignatures.length !== approvals.length) throw new Error("Approval signatures must map one-to-one to the approval records");
  return { payload: p, payloadDigest: digest(canonical(p)), approvals, issuedAt, expiresAt };
}

export async function getAdoptionStatus() {
  const record = await GovernmentAdoption.findOne({ state: { $nin: ["REVOKED"] } }).select("state countryCode jurisdictionCode expiresAt").lean();
  if (!record || record.state !== "ACTIVE" || new Date(record.expiresAt) <= new Date()) return { adoptionStatus: record?.state ?? "AWAITING_GOVERNMENT_ADOPTION", operationalAccessEnabled: false };
  // This phase deliberately does not activate operational law-enforcement access.
  return { adoptionStatus: record.state, operationalAccessEnabled: false };
}

export const allowedAdoptionTransitions: Record<AdoptionState, AdoptionState[]> = {
  AWAITING_GOVERNMENT_ADOPTION: ["APPLICATION_RECEIVED"], APPLICATION_RECEIVED: ["EVIDENCE_UNDER_REVIEW"],
  EVIDENCE_UNDER_REVIEW: ["ADOPTION_VERIFIED"], ADOPTION_VERIFIED: ["APPROVED_FOR_TESTING"],
  APPROVED_FOR_TESTING: ["TESTING_ONLY"], TESTING_ONLY: ["APPROVED_FOR_PRODUCTION"],
  APPROVED_FOR_PRODUCTION: ["ACTIVE"], ACTIVE: ["SUSPENDED", "REVOKED"], SUSPENDED: ["ACTIVE", "REVOKED"], REVOKED: [],
};

export async function appendGovernanceEvent(input: { eventType: string; actorId: string; resourceType: string; resourceId: string; payload: unknown; session?: mongoose.ClientSession }) {
  const last = await GovernanceEvent.findOne().sort({ sequence: -1 }).session(input.session ?? null).lean();
  const sequence = (last?.sequence ?? 0) + 1;
  const occurredAt = new Date(); const payloadDigest = digest(canonical(input.payload));
  const previousHash = last?.eventHash ?? "GENESIS";
  const eventHash = digest(canonical({ sequence, eventType: input.eventType, actorId: input.actorId, resourceType: input.resourceType, resourceId: input.resourceId, occurredAt: occurredAt.toISOString(), payloadDigest, previousHash }));
  await GovernanceEvent.create([{ sequence, eventType: input.eventType, actorId: input.actorId, resourceType: input.resourceType, resourceId: input.resourceId, occurredAt, payloadDigest, previousHash, eventHash }], input.session ? { session: input.session } : undefined);
  return { sequence, eventHash };
}

export function assertAdoptionTransition(input: { from: AdoptionState; to: AdoptionState; actorId: string; approvals: Array<{ actorId: string; role: string; decision: string; evidenceDigest: string }> }) {
  if (!allowedAdoptionTransitions[input.from].includes(input.to)) throw new Error(`Illegal adoption transition: ${input.from} -> ${input.to}`);
  if (!input.actorId || input.approvals.some(a => a.actorId === input.actorId)) throw new Error("Transition actor cannot approve their own transition");
  const requiredRoles: Partial<Record<AdoptionState, string[]>> = {
    APPLICATION_RECEIVED: ["GOVERNMENT_SUBMITTER"], EVIDENCE_UNDER_REVIEW: ["LEGAL_VERIFIER"],
    ADOPTION_VERIFIED: ["LEGAL_VERIFIER", "GOVERNMENT_AUTHORITY_VERIFIER"], APPROVED_FOR_TESTING: ["SECURITY_APPROVER"],
    TESTING_ONLY: ["TEST_ENVIRONMENT_AUTHORIZER"], APPROVED_FOR_PRODUCTION: ["LEGAL_VERIFIER", "SECURITY_APPROVER", "PRODUCTION_AUTHORIZER"],
    ACTIVE: ["INDEPENDENT_RELEASE_AUTHORIZER", "GOVERNMENT_AUTHORITY_VERIFIER"], SUSPENDED: ["SECURITY_RESPONDER"], REVOKED: ["GOVERNMENT_REVOCATION_AUTHORITY"],
  };
  const required = requiredRoles[input.to] ?? [];
  const roles = new Set(input.approvals.filter(a => a.decision === "APPROVE" && /^[a-f0-9]{64}$/.test(a.evidenceDigest)).map(a => a.role));
  if (required.some(role => !roles.has(role))) throw new Error("Required independent transition approvals are missing");
  const actors = input.approvals.map(a => a.actorId);
  if (new Set(actors).size !== actors.length) throw new Error("Approval identities must be distinct");
  return true;
}
