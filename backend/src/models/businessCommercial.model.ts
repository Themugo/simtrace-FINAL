import mongoose, { Schema } from "mongoose";
const timestamps = { timestamps: true, versionKey: false } as const;

const organizationMappingSchema = new Schema({
  partnerId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, unique: true },
  commercialOrganizationId: { type: String, required: true, unique: true, match: /^[0-9a-f-]{36}$/i },
  registrationNumber: { type: String, required: true, trim: true, maxlength: 100 },
  status: { type: String, enum: ["pending_review","active","suspended","revoked"], default: "pending_review", index: true },
  verificationStatus: { type: String, enum: ["unverified","verified","rejected"], default: "unverified" },
  createdBy: { type: String, required: true }, reviewedBy: String, reviewedAt: Date, reviewNote: String,
  suspendedAt: Date, revokedAt: Date, history: [{ action: String, actorId: String, at: Date, note: String }],
}, timestamps);
organizationMappingSchema.index({ partnerId: 1, status: 1 });

const branchSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  code: { type: String, required: true, uppercase: true, trim: true, maxlength: 30 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  address: { type: String, maxlength: 500 }, county: { type: String, maxlength: 100 }, country: { type: String, default: "KE" },
  contactEmail: { type: String, lowercase: true, trim: true }, contactPhone: String,
  managerUserId: String,
  status: { type: String, enum: ["active","suspended","closed"], default: "active", index: true },
  createdBy: { type: String, required: true }, closedAt: Date,
}, timestamps);
branchSchema.index({ organizationId: 1, code: 1 }, { unique: true });

const providerSchema = new Schema({
  code: { type: String, required: true, unique: true, lowercase: true },
  displayName: { type: String, required: true },
  status: { type: String, enum: ["not_configured","awaiting_credentials","awaiting_approval","testing","active","suspended","failed"], default: "not_configured", index: true },
  sandboxEnabled: { type: Boolean, default: false }, productionEnabled: { type: Boolean, default: false },
  secretRef: String, approvedProducts: [String], lastHealthCheckAt: Date, lastHealthStatus: String,
}, timestamps);

const reportArtifactSchema = new Schema({
  reportId: { type: Schema.Types.ObjectId, ref: "BusinessInspectionReport", required: true, unique: true },
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  branchId: { type: Schema.Types.ObjectId, ref: "InstitutionalBranch", default: null, index: true },
  storageKey: { type: String, required: true, unique: true },
  sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  sizeBytes: { type: Number, required: true, min: 1 },
  mimeType: { type: String, enum: ["application/pdf"], default: "application/pdf" },
  generatedBy: { type: String, required: true },
  expiresAt: Date, status: { type: String, enum: ["available","expired","deleted"], default: "available", index: true },
}, timestamps);
reportArtifactSchema.index({ organizationId: 1, createdAt: -1 });

export const BusinessOrganizationMapping: mongoose.Model<Record<string, any>> = mongoose.models.BusinessOrganizationMapping || mongoose.model("BusinessOrganizationMapping", organizationMappingSchema);
export const InstitutionalBranch: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalBranch || mongoose.model("InstitutionalBranch", branchSchema);
export const BusinessVerificationProvider: mongoose.Model<Record<string, any>> = mongoose.models.BusinessVerificationProvider || mongoose.model("BusinessVerificationProvider", providerSchema);
export const BusinessReportArtifact: mongoose.Model<Record<string, any>> = mongoose.models.BusinessReportArtifact || mongoose.model("BusinessReportArtifact", reportArtifactSchema);
