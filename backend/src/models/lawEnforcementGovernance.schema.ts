import { Document, Schema } from "mongoose";

export type AdoptionState =
  | "AWAITING_GOVERNMENT_ADOPTION"
  | "APPLICATION_RECEIVED"
  | "EVIDENCE_UNDER_REVIEW"
  | "ADOPTION_VERIFIED"
  | "APPROVED_FOR_TESTING"
  | "TESTING_ONLY"
  | "APPROVED_FOR_PRODUCTION"
  | "ACTIVE"
  | "SUSPENDED"
  | "REVOKED";

export interface IGovernmentAdoption extends Document {
  authorityId: string;
  authorityName: string;
  countryCode: string;
  jurisdictionCode: string;
  responsibleBody: string;
  legalMandateReference: string;
  instrumentReference: string;
  instrumentSha256: string;
  issuer: string;
  signerKeyId: string;
  signatureAlgorithm: string;
  artifactNonce: string;
  issuedAt: Date;
  expiresAt: Date;
  state: AdoptionState;
  approvals: Array<{ approvalId: string; actorId: string; role: string; decision: string; approvedAt: Date; evidenceDigest: string }>;
  policyVersion: string;
  createdAt: Date;
  updatedAt: Date;
}

export const approvalSchema = new Schema({
  approvalId: { type: String, required: true }, actorId: { type: String, required: true },
  role: { type: String, required: true }, decision: { type: String, required: true, enum: ["APPROVE"] },
  approvedAt: { type: Date, required: true }, evidenceDigest: { type: String, required: true },
}, { _id: false, strict: "throw" });

export const adoptionSchema = new Schema<IGovernmentAdoption>({
  authorityId: { type: String, required: true, unique: true }, authorityName: { type: String, required: true },
  countryCode: { type: String, required: true, uppercase: true, minlength: 2, maxlength: 3 },
  jurisdictionCode: { type: String, required: true }, responsibleBody: { type: String, required: true },
  legalMandateReference: { type: String, required: true }, instrumentReference: { type: String, required: true },
  instrumentSha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ }, issuer: { type: String, required: true },
  signerKeyId: { type: String, required: true }, signatureAlgorithm: { type: String, required: true, enum: ["Ed25519", "RSA-SHA256"] },
  artifactNonce: { type: String, required: true, unique: true }, issuedAt: { type: Date, required: true }, expiresAt: { type: Date, required: true },
  state: { type: String, required: true, enum: ["AWAITING_GOVERNMENT_ADOPTION", "APPLICATION_RECEIVED", "EVIDENCE_UNDER_REVIEW", "ADOPTION_VERIFIED", "APPROVED_FOR_TESTING", "TESTING_ONLY", "APPROVED_FOR_PRODUCTION", "ACTIVE", "SUSPENDED", "REVOKED"], default: "ADOPTION_VERIFIED" },
  approvals: { type: [approvalSchema], required: true }, policyVersion: { type: String, required: true },
}, { timestamps: true, strict: "throw" });
adoptionSchema.index({ countryCode: 1, jurisdictionCode: 1, state: 1 });

export interface IGovernanceEvent extends Document { sequence: number; eventType: string; actorId: string; resourceType: string; resourceId: string; occurredAt: Date; payloadDigest: string; previousHash: string; eventHash: string; }
export const eventSchema = new Schema<IGovernanceEvent>({
  sequence: { type: Number, required: true, unique: true }, eventType: { type: String, required: true },
  actorId: { type: String, required: true }, resourceType: { type: String, required: true }, resourceId: { type: String, required: true },
  occurredAt: { type: Date, required: true }, payloadDigest: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  previousHash: { type: String, required: true }, eventHash: { type: String, required: true, unique: true, match: /^[a-f0-9]{64}$/ },
}, { timestamps: false, strict: "throw" });

eventSchema.index({ resourceType: 1, resourceId: 1, sequence: 1 });

export type GovernanceUnitType = "NATIONAL_AUTHORITY" | "MINISTRY" | "NATIONAL_COMMAND" | "REGIONAL_COMMAND" | "COUNTY_COMMAND" | "SUBCOUNTY_COMMAND" | "STATION" | "OPERATIONAL_UNIT";
export interface IGovernanceUnit extends Document {
  unitId: string; officialCode: string; officialName: string; unitType: GovernanceUnitType; authorityId: string;
  countryCode: string; jurisdictionCode: string; parentUnitId?: string; status: "PENDING_APPROVAL" | "ACTIVE" | "SUSPENDED" | "CLOSED";
  address?: string; contactReference?: string; effectiveAt: Date; closedAt?: Date; createdBy: string; approvedBy?: string; version: number;
}
export const unitSchema = new Schema<IGovernanceUnit>({
  unitId: { type: String, required: true, unique: true }, officialCode: { type: String, required: true, trim: true },
  officialName: { type: String, required: true, trim: true }, unitType: { type: String, required: true, enum: ["NATIONAL_AUTHORITY", "MINISTRY", "NATIONAL_COMMAND", "REGIONAL_COMMAND", "COUNTY_COMMAND", "SUBCOUNTY_COMMAND", "STATION", "OPERATIONAL_UNIT"] },
  authorityId: { type: String, required: true, index: true }, countryCode: { type: String, required: true, uppercase: true },
  jurisdictionCode: { type: String, required: true }, parentUnitId: { type: String },
  status: { type: String, required: true, enum: ["PENDING_APPROVAL", "ACTIVE", "SUSPENDED", "CLOSED"], default: "PENDING_APPROVAL" },
  address: { type: String }, contactReference: { type: String }, effectiveAt: { type: Date, required: true }, closedAt: { type: Date },
  createdBy: { type: String, required: true }, approvedBy: { type: String }, version: { type: Number, required: true, default: 1 },
}, { timestamps: true, strict: "throw" });
unitSchema.index({ authorityId: 1, jurisdictionCode: 1, officialCode: 1 }, { unique: true });
unitSchema.index({ authorityId: 1, parentUnitId: 1, unitType: 1, status: 1 });
unitSchema.index({ officialName: "text", officialCode: "text" });

