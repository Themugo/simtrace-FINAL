import { Document, Schema } from "mongoose";

export type OfficerIdentityStatus = "INVITED" | "PENDING_IDENTITY_VERIFICATION" | "IDENTITY_EVIDENCE_SUBMITTED" | "UNDER_VERIFICATION" | "VERIFIED" | "REJECTED" | "VERIFICATION_EXPIRED" | "SUSPENDED" | "REVOKED";
export type AppointmentStatus = "PENDING" | "UNDER_REVIEW" | "APPROVED" | "ACTIVE" | "SUSPENDED" | "TERMINATED" | "REVOKED" | "EXPIRED";
export type AssignmentStatus = "DRAFT" | "SUBMITTED" | "PENDING_APPROVAL" | "APPROVED" | "SCHEDULED" | "ACTIVE" | "SUSPENDED" | "TRANSFERRED" | "ENDED" | "REVOKED";

const digestPattern = /^[a-f0-9]{64}$/;
export const evidenceRefSchema = new Schema({ reference: { type: String, required: true, maxlength: 300 }, sha256: { type: String, required: true, match: digestPattern }, classification: { type: String, required: true, enum: ["IDENTITY", "APPOINTMENT", "ASSIGNMENT", "OTHER"] } }, { _id: false, strict: "throw" });

export interface IOfficerIdentity extends Document {
  officerId: string; authorityId: string; agencyId: string; countryCode: string; jurisdictionCode: string;
  personnelIdDigest: string; personnelIdLast4: string; legalName: string; linkedUserId?: string;
  status: OfficerIdentityStatus; verificationMethod?: string; verificationReference?: string;
  verifiedBy?: string; verifiedAt?: Date; evidence: Array<{reference:string;sha256:string;classification:string}>;
  version: number;
}
export const identitySchema = new Schema<IOfficerIdentity>({
  officerId: { type: String, required: true, unique: true },
  authorityId: { type: String, required: true, index: true },
  agencyId: { type: String, required: true, index: true },
  countryCode: { type: String, required: true, uppercase: true },
  jurisdictionCode: { type: String, required: true, index: true },
  personnelIdDigest: { type: String, required: true, match: digestPattern, select: false },
  personnelIdLast4: { type: String, required: true, maxlength: 4 },
  legalName: { type: String, required: true, trim: true, maxlength: 160 },
  linkedUserId: { type: String, sparse: true, unique: true },
  status: { type: String, required: true, enum: ["INVITED","PENDING_IDENTITY_VERIFICATION","IDENTITY_EVIDENCE_SUBMITTED","UNDER_VERIFICATION","VERIFIED","REJECTED","VERIFICATION_EXPIRED","SUSPENDED","REVOKED"], default: "INVITED", index: true },
  verificationMethod: { type: String, enum: ["GOVERNMENT_REGISTRY","OFFICIAL_DOCUMENT","MANUAL_DUAL_REVIEW"] },
  verificationReference: { type: String, maxlength: 300 },
  verifiedBy: { type: String }, verifiedAt: { type: Date },
  evidence: { type: [evidenceRefSchema], default: [] },
  version: { type: Number, required: true, default: 1 },
}, { timestamps: true, strict: "throw" });
identitySchema.index({ authorityId: 1, agencyId: 1, personnelIdDigest: 1 }, { unique: true });
identitySchema.index({ authorityId: 1, jurisdictionCode: 1, status: 1 });

export interface IOfficerInvitation extends Document {
  invitationId: string; officerId: string; tokenDigest: string; invitedBy: string; authorityId: string;
  unitId: string; expiresAt: Date; acceptedAt?: Date; revokedAt?: Date; createdAt: Date;
}
export const invitationSchema = new Schema<IOfficerInvitation>({
  invitationId: { type: String, required: true, unique: true },
  officerId: { type: String, required: true, index: true },
  tokenDigest: { type: String, required: true, unique: true, select: false },
  invitedBy: { type: String, required: true }, authorityId: { type: String, required: true },
  unitId: { type: String, required: true }, expiresAt: { type: Date, required: true, index: true },
  acceptedAt: { type: Date }, revokedAt: { type: Date },
}, { timestamps: true, strict: "throw" });

export interface IOfficerAppointment extends Document {
  appointmentId: string; officerId: string; authorityId: string; agencyId: string; appointmentType: string;
  rankCode: string; status: AppointmentStatus; effectiveFrom: Date; effectiveTo?: Date;
  evidence: Array<{reference:string;sha256:string;classification:string}>; submittedBy: string; approvedBy?: string; approvedAt?: Date; version: number;
}
export const appointmentSchema = new Schema<IOfficerAppointment>({
  appointmentId: { type: String, required: true, unique: true },
  officerId: { type: String, required: true, index: true }, authorityId: { type: String, required: true, index: true },
  agencyId: { type: String, required: true }, appointmentType: { type: String, required: true, maxlength: 80 },
  rankCode: { type: String, required: true, maxlength: 80 }, status: { type: String, required: true, enum: ["PENDING","UNDER_REVIEW","APPROVED","ACTIVE","SUSPENDED","TERMINATED","REVOKED","EXPIRED"], default: "PENDING" },
  effectiveFrom: { type: Date, required: true }, effectiveTo: { type: Date },
  evidence: { type: [evidenceRefSchema], default: [] }, submittedBy: { type: String, required: true },
  approvedBy: { type: String }, approvedAt: { type: Date }, version: { type: Number, required: true, default: 1 },
}, { timestamps: true, strict: "throw" });
appointmentSchema.index({ officerId: 1, status: 1, effectiveFrom: 1 });

export interface IOfficerAssignment extends Document {
  assignmentId: string; officerId: string; authorityId: string; agencyId: string; unitId: string; stationId?: string;
  assignmentType: string; appointmentId: string; status: AssignmentStatus; effectiveFrom: Date; effectiveTo?: Date;
  submittedBy: string; approvedBy?: string; approvedAt?: Date; previousAssignmentId?: string;
  transferReasonDigest?: string; version: number;
}
export const assignmentSchema = new Schema<IOfficerAssignment>({
  assignmentId: { type: String, required: true, unique: true }, officerId: { type: String, required: true, index: true },
  authorityId: { type: String, required: true, index: true }, agencyId: { type: String, required: true },
  unitId: { type: String, required: true, index: true }, stationId: { type: String, index: true },
  assignmentType: { type: String, required: true, maxlength: 80 }, appointmentId: { type: String, required: true, index: true },
  status: { type: String, required: true, enum: ["DRAFT","SUBMITTED","PENDING_APPROVAL","APPROVED","SCHEDULED","ACTIVE","SUSPENDED","TRANSFERRED","ENDED","REVOKED"], default: "DRAFT", index: true },
  effectiveFrom: { type: Date, required: true }, effectiveTo: { type: Date },
  submittedBy: { type: String, required: true }, approvedBy: { type: String }, approvedAt: { type: Date },
  previousAssignmentId: { type: String }, transferReasonDigest: { type: String, match: digestPattern },
  version: { type: Number, required: true, default: 1 },
}, { timestamps: true, strict: "throw" });
assignmentSchema.index({ officerId: 1, status: 1, effectiveFrom: 1, effectiveTo: 1 });
assignmentSchema.index({ officerId: 1 }, { unique: true, partialFilterExpression: { status: "ACTIVE" } });

export interface ISupervisorRelationship extends Document {
  relationshipId: string; supervisorOfficerId: string; subordinateOfficerId?: string; unitId: string;
  relationshipType: string; effectiveFrom: Date; effectiveTo?: Date; status: "PENDING_APPROVAL" | "ACTIVE" | "ENDED" | "REVOKED";
  submittedBy: string; approvedBy?: string; version: number;
}
export const supervisorSchema = new Schema<ISupervisorRelationship>({
  relationshipId: { type: String, required: true, unique: true },
  supervisorOfficerId: { type: String, required: true, index: true }, subordinateOfficerId: { type: String, index: true },
  unitId: { type: String, required: true, index: true }, relationshipType: { type: String, required: true, maxlength: 80 },
  effectiveFrom: { type: Date, required: true }, effectiveTo: { type: Date },
  status: { type: String, required: true, enum: ["PENDING_APPROVAL","ACTIVE","ENDED","REVOKED"], default: "PENDING_APPROVAL" },
  submittedBy: { type: String, required: true }, approvedBy: { type: String }, version: { type: Number, default: 1 },
}, { timestamps: true, strict: "throw" });



export interface IOfficerRoleGrant extends Document {
  grantId: string; officerId: string; authorityId: string; roleCode: string; scopeUnitIds: string[];
  effectiveFrom: Date; effectiveTo?: Date; status: "PENDING_APPROVAL" | "ACTIVE" | "REVOKED";
  grantedBy: string; approvedBy?: string; version: number;
}
export const roleGrantSchema = new Schema<IOfficerRoleGrant>({
  grantId: { type: String, required: true, unique: true }, officerId: { type: String, required: true, index: true },
  authorityId: { type: String, required: true }, roleCode: { type: String, required: true, maxlength: 80 },
  scopeUnitIds: { type: [String], required: true, validate: (v: string[]) => v.length > 0 && v.length <= 500 },
  effectiveFrom: { type: Date, required: true }, effectiveTo: { type: Date },
  status: { type: String, required: true, enum: ["PENDING_APPROVAL","ACTIVE","REVOKED"], default: "PENDING_APPROVAL" },
  grantedBy: { type: String, required: true }, approvedBy: { type: String }, version: { type: Number, default: 1 },
}, { timestamps: true, strict: "throw" });
roleGrantSchema.index({ officerId: 1, status: 1, roleCode: 1, effectiveFrom: 1 });

export const officerBootstrapNonceSchema = new Schema({
  nonce: { type: String, required: true, unique: true },
  artifactDigest: { type: String, required: true },
  officerId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
}, { timestamps: false, strict: "throw" });
