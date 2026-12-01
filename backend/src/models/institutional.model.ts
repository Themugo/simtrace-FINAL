import mongoose, { Schema } from "mongoose";

const { ObjectId } = Schema.Types;
const timestamps = { timestamps: true, versionKey: false } as const;

const partnerSchema = new Schema({
  legalName: { type: String, required: true, trim: true, maxlength: 180 },
  displayName: { type: String, trim: true, maxlength: 120 },
  category: { type: String, enum: ["telecom", "insurance", "education", "corporate", "repair_center", "safeguarding", "law_enforcement", "emergency_response", "other"], required: true, index: true },
  country: { type: String, required: true, uppercase: true, minlength: 2, maxlength: 2, default: "KE" },
  jurisdiction: { type: String, required: true, default: "KE" },
  registrationNumber: { type: String, trim: true, maxlength: 100 },
  website: { type: String, trim: true, maxlength: 250 },
  officialEmail: { type: String, trim: true, lowercase: true, maxlength: 180 },
  phone: { type: String, trim: true, maxlength: 40 },
  registeredAddress: { type: String, trim: true, maxlength: 500 },
  createdBy: { type: String, required: true, index: true },
  ownerUserIds: { type: [String], default: [] },
  memberUserIds: { type: [String], default: [] },
  verificationStatus: { type: String, enum: ["draft", "submitted", "under_review", "more_information_required", "verified", "rejected", "expired"], default: "submitted", index: true },
  verificationEvidence: [{ reference: String, documentType: String, submittedAt: Date }],
  verificationReviewedBy: String,
  verificationReviewedAt: Date,
  verificationReviewNote: { type: String, maxlength: 2000 },
  verificationExpiresAt: Date,
  status: { type: String, enum: ["pending", "active", "suspended", "terminated"], default: "pending", index: true },
  suspensionReason: String,
}, timestamps);
partnerSchema.index({ createdBy: 1, createdAt: -1 });
partnerSchema.index({ ownerUserIds: 1, status: 1 });
partnerSchema.index({ category: 1, verificationStatus: 1, status: 1 });


const institutionalMemberSchema = new Schema({
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  userId: { type: String, required: true, index: true },
  email: { type: String, lowercase: true, trim: true },
  role: { type: String, enum: ["owner", "institution_admin", "security_admin", "operations_manager", "request_officer", "compliance_officer", "technical_integration_admin", "investigator", "claims_officer", "auditor", "viewer"], default: "viewer" },
  permissions: [{ type: String }],
  branchIds: [{ type: ObjectId, ref: "InstitutionalBranch" }],
  status: { type: String, enum: ["invited", "active", "suspended", "removed", "expired"], default: "active", index: true },
  invitedBy: { type: String, required: true },
  inviteExpiresAt: { type: Date, index: true },
  joinedAt: Date,
}, timestamps);
institutionalMemberSchema.index({ partnerId: 1, userId: 1 }, { unique: true });
institutionalMemberSchema.index({ userId: 1, status: 1 });

const agreementSchema = new Schema({
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  category: { type: String, enum: ["partnership", "telecom_integration", "data_sharing", "safeguarding", "emergency_response", "lawful_request", "technical_integration"], required: true },
  version: { type: Number, min: 1, default: 1 },
  documentReference: { type: String, required: true, maxlength: 300 },
  documentSha256: { type: String, match: /^[a-f0-9]{64}$/i },
  status: { type: String, enum: ["draft", "internal_review", "partner_review", "approved_for_signature", "executed", "active", "expiring", "expired", "suspended", "terminated", "rejected"], default: "draft", index: true },
  effectiveAt: Date,
  expiresAt: Date,
  institutionalSignatory: { name: String, title: String, signedAt: Date, evidenceReference: String },
  simtraceSignatory: { name: String, title: String, signedAt: Date, evidenceReference: String },
  approvedBy: String,
  approvedAt: Date,
  reviewNotes: { type: String, maxlength: 3000 },
  permittedPurposes: [{ type: String, maxlength: 300 }],
  jurisdiction: { type: String, default: "KE" },
  createdBy: { type: String, required: true },
}, timestamps);
agreementSchema.index({ partnerId: 1, status: 1, expiresAt: 1 });
agreementSchema.index({ partnerId: 1, title: 1, version: 1 }, { unique: true });

const scopeGrantSchema = new Schema({
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  agreementId: { type: ObjectId, ref: "InstitutionalAgreement", required: true, index: true },
  scope: { type: String, required: true, maxlength: 100 },
  purpose: { type: String, required: true, maxlength: 300 },
  allowedFields: { type: [String], default: [] },
  maxRequestsPerDay: { type: Number, min: 1, max: 100000, default: 100 },
  validFrom: { type: Date, required: true, default: Date.now },
  validUntil: Date,
  status: { type: String, enum: ["pending", "active", "revoked", "expired", "suspended"], default: "pending", index: true },
  approvedBy: String,
  approvedAt: Date,
  revokedBy: String,
  revokedAt: Date,
  createdBy: { type: String, required: true },
}, timestamps);
scopeGrantSchema.index({ partnerId: 1, scope: 1, status: 1 });
scopeGrantSchema.index({ agreementId: 1, scope: 1 }, { unique: true });

const authorizationSchema = new Schema({
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  subjectUserId: { type: String, required: true, index: true },
  scopes: [{ type: String }],
  purpose: { type: String, required: true, maxlength: 300 },
  basis: { type: String, enum: ["subject_consent", "verified_guardian_authorization", "legal_process", "emergency_review"], required: true },
  confidential: { type: Boolean, default: false, index: true },
  evidenceReference: String,
  legalAuthorityId: { type: ObjectId, ref: "InstitutionalLegalAuthority" },
  status: { type: String, enum: ["active", "revoked", "expired", "pending_review"], default: "active", index: true },
  grantedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 90 * 86400000) },
  revokedAt: Date,
  revokedBy: String,
  createdBy: { type: String, required: true },
}, timestamps);
authorizationSchema.index({ partnerId: 1, subjectUserId: 1, status: 1, expiresAt: 1 });

const legalAuthoritySchema = new Schema({
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  submittedBy: { type: String, required: true },
  targetUserId: { type: String, required: true, index: true },
  authorityType: { type: String, enum: ["court_order", "statutory_request", "guardian_authority", "emergency_basis", "other"], required: true },
  issuingAuthority: { type: String, required: true, maxlength: 180 },
  referenceNumber: { type: String, required: true, maxlength: 120 },
  jurisdiction: { type: String, required: true, default: "KE" },
  issuedAt: Date,
  expiresAt: Date,
  scopeDescription: { type: String, required: true, maxlength: 1500 },
  authorizedScopes: [{ type: String }],
  evidenceReference: { type: String, required: true, maxlength: 300 },
  confidentialityRequired: { type: Boolean, default: false },
  verificationStatus: { type: String, enum: ["submitted", "under_review", "verified", "rejected", "expired", "revoked"], default: "submitted", index: true },
  reviewedBy: String,
  reviewedAt: Date,
  reviewNotes: String,
}, timestamps);
legalAuthoritySchema.index({ partnerId: 1, referenceNumber: 1 }, { unique: true });

const accessRequestSchema = new Schema({
  requestRef: { type: String, required: true, unique: true, index: true },
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  requestedBy: { type: String, required: true, index: true },
  targetUserId: { type: String, required: true, index: true },
  scope: { type: String, required: true },
  purpose: { type: String, required: true, maxlength: 500 },
  jurisdiction: { type: String, required: true, default: "KE" },
  authorizationId: { type: ObjectId, ref: "InstitutionalAuthorization" },
  legalAuthorityId: { type: ObjectId, ref: "InstitutionalLegalAuthority" },
  urgency: { type: String, enum: ["routine", "urgent", "emergency"], default: "routine" },
  evidenceReferences: [{ type: String }],
  confidential: { type: Boolean, default: false, index: true },
  status: { type: String, enum: ["draft", "submitted", "validation_failed", "authorization_review", "legal_review", "more_information_required", "approved", "rejected", "processing", "completed", "cancelled", "expired", "failed"], default: "submitted", index: true },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 30 * 86400000), index: true },
  decisionReason: String,
  reviewedBy: String,
  reviewedAt: Date,
  resultSummary: Schema.Types.Mixed,
  disclosedFields: [{ type: String }],
  executedAt: Date,
  executedBy: String,
  postEventReviewStatus: { type: String, enum: ["not_required", "pending", "reviewed", "escalated", "non_compliant"], default: "not_required", index: true },
  postEventReviewedBy: String,
  postEventReviewedAt: Date,
  postEventReviewNotes: String,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });
accessRequestSchema.index({ partnerId:  1, createdAt: -1 });
accessRequestSchema.index({ targetUserId: 1, createdAt: -1 });

const providerSchema = new Schema({
  providerCode: { type: String, required: true, unique: true, lowercase: true },
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", index: true },
  displayName: { type: String, required: true },
  country: { type: String, required: true, default: "KE" },
  onboardingStatus: { type: String, enum: ["not_started", "documentation_review", "application_submitted", "provider_review", "credentials_pending", "sandbox_configured", "sandbox_testing", "production_approval", "active", "suspended"], default: "not_started", index: true },
  approvedProducts: [{ type: String }],
  agreementIds: [{ type: ObjectId, ref: "InstitutionalAgreement" }],
  sandboxSecretRef: String,
  productionSecretRef: String,
  webhookSecretRef: String,
  sandboxBaseUrl: String,
  productionBaseUrl: String,
  productionApprovedBy: String,
  productionApprovedAt: Date,
  lastHealthCheckAt: Date,
  lastHealthStatus: { type: String, enum: ["unknown", "healthy", "degraded", "offline"], default: "unknown" },
  notes: String,
  updatedBy: String,
}, timestamps);



const institutionalEvidenceSchema = new Schema({
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  submittedBy: { type: String, required: true, index: true },
  evidenceType: { type: String, enum: ["institution_registration", "licence", "agreement", "signature", "legal_authority", "request_supporting", "compliance_resolution", "incident_supporting", "other"], required: true },
  provider: { type: String, required: true, maxlength: 80 },
  providerObjectKey: { type: String, required: true, select: false },
  originalName: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, required: true, maxlength: 120 },
  sizeBytes: { type: Number, required: true, min: 1, max: 10485760 },
  sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/i },
  idempotencyKey: { type: String, maxlength: 128, select: false },
  status: { type: String, enum: ["upload_pending", "scan_pending", "available", "rejected", "integrity_failed", "retention_pending", "deleted"], default: "upload_pending", index: true },
  malwareScanStatus: { type: String, enum: ["not_configured", "pending", "clean", "infected"], default: "pending" },
  malwareScan: { provider: String, version: String, scannedAt: Date, status: String, detection: String, failureReason: String, retryCount: { type: Number, default: 0 }, correlationId: String },
  legalHold: { type: Boolean, default: false, index: true },
  retentionUntil: Date,
  receivedAt: { type: Date, default: Date.now },
}, timestamps);
institutionalEvidenceSchema.index({ partnerId: 1, submittedBy: 1, createdAt: -1 });
institutionalEvidenceSchema.index({ partnerId: 1, submittedBy: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });

const complianceCaseSchema = new Schema({
  caseRef: { type: String, required: true, unique: true, index: true },
  caseType: { type: String, enum: ["data_access", "data_correction", "data_deletion", "data_portability", "processing_objection", "restriction", "privacy_complaint", "personal_data_breach", "security_incident"], required: true, index: true },
  reportedBy: { type: String, required: true, index: true },
  subjectUserId: { type: String, index: true },
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", index: true },
  description: { type: String, required: true, maxlength: 5000 },
  requestedAction: { type: String, maxlength: 2000 },
  dataCategories: [{ type: String, maxlength: 100 }],
  evidenceReferences: [{ type: String, maxlength: 300 }],
  severity: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium", index: true },
  incidentAt: Date,
  discoveredAt: Date,
  breachRole: { type: String, enum: ["data_controller", "data_processor", "unknown"] },
  regulatoryDueAt: Date,
  regulatoryAlertedAt: Date,
  affectedUsersEstimate: { type: Number, min: 0 },
  containmentActions: [{ type: String, maxlength: 1000 }],
  regulatoryNotificationStatus: { type: String, enum: ["not_assessed", "required", "not_required", "submitted"], default: "not_assessed" },
  regulatoryNotificationReference: String,
  status: { type: String, enum: ["submitted", "triage", "under_review", "more_information_required", "approved", "rejected", "in_progress", "contained", "escalated", "resolved", "closed", "cancelled", "overdue"], default: "submitted", index: true },
  assignedTo: String,
  reviewedBy: String,
  reviewedAt: Date,
  reviewNotes: String,
  resolution: { type: String, enum: ["fulfilled", "partially_fulfilled", "declined", "contained", "no_breach_confirmed", "other"] },
  resolutionNotes: String,
  resolutionReference: String,
  dueAt: { type: Date, index: true },
  closedAt: Date,
}, timestamps);
complianceCaseSchema.index({ subjectUserId: 1, createdAt: -1 });
complianceCaseSchema.index({ caseType: 1, status: 1, dueAt: 1 });

const auditSchema = new Schema({
  actorUserId: { type: String, required: true, index: true },
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", index: true },
  resourceType: { type: String, required: true, index: true },
  resourceId: String,
  action: { type: String, required: true, index: true },
  outcome: { type: String, enum: ["allowed", "denied", "recorded"], default: "recorded" },
  reasonCode: String,
  metadata: { type: Schema.Types.Mixed, default: {} },
  ipAddress: String,
  userAgent: String,
  occurredAt: { type: Date, default: Date.now, index: true },
}, { versionKey: false });
auditSchema.index({ partnerId: 1, occurredAt: -1 });

export const InstitutionalPartner: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalPartner || mongoose.model("InstitutionalPartner", partnerSchema);
export const InstitutionalMember: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalMember || mongoose.model("InstitutionalMember", institutionalMemberSchema);
export const InstitutionalAgreement: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalAgreement || mongoose.model("InstitutionalAgreement", agreementSchema);
export const InstitutionalScopeGrant: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalScopeGrant || mongoose.model("InstitutionalScopeGrant", scopeGrantSchema);
export const InstitutionalAuthorization: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalAuthorization || mongoose.model("InstitutionalAuthorization", authorizationSchema);
export const InstitutionalLegalAuthority: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalLegalAuthority || mongoose.model("InstitutionalLegalAuthority", legalAuthoritySchema);
export const InstitutionalAccessRequest: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalAccessRequest || mongoose.model("InstitutionalAccessRequest", accessRequestSchema);
export const TelecomProviderIntegration: mongoose.Model<Record<string, any>> = mongoose.models.TelecomProviderIntegration || mongoose.model("TelecomProviderIntegration", providerSchema);
export const InstitutionalEvidence: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalEvidence || mongoose.model("InstitutionalEvidence", institutionalEvidenceSchema);
export const InstitutionalComplianceCase: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalComplianceCase || mongoose.model("InstitutionalComplianceCase", complianceCaseSchema);
export const InstitutionalAuditEvent: mongoose.Model<Record<string, any>> = mongoose.models.InstitutionalAuditEvent || mongoose.model("InstitutionalAuditEvent", auditSchema);
