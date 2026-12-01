import mongoose, { Schema } from "mongoose";

export type FamilyRole = "owner" | "guardian" | "dependent" | "adult_member" | "trusted_contact";
export type FamilyPermission = "receive_safety_alerts" | "receive_checkin_alerts" | "request_checkin" | "view_location" | "manage_dependent_safety";

const familySchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  createdBy: { type: String, required: true, index: true },
  status: { type: String, enum: ["active", "suspended", "closed"], default: "active", index: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });
familySchema.index({ createdBy: 1, createdAt: -1 });

const membershipSchema = new Schema({
  familyId: { type: Schema.Types.ObjectId, ref: "Family", required: true, index: true },
  userId: { type: String, required: true, index: true },
  role: { type: String, enum: ["owner", "guardian", "dependent", "adult_member", "trusted_contact"], required: true },
  relationship: { type: String, maxlength: 60 },
  status: { type: String, enum: ["pending", "pending_review", "active", "suspended", "revoked"], default: "pending", index: true },
  permissions: { type: [String], default: [] },
  consentId: { type: Schema.Types.ObjectId, ref: "FamilyConsent" },
  verifiedBy: String,
  verifiedAt: Date,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });
membershipSchema.index({ familyId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ userId: 1, status: 1 });

const invitationSchema = new Schema({
  familyId: { type: Schema.Types.ObjectId, ref: "Family", required: true, index: true },
  invitedBy: { type: String, required: true },
  inviteeUserId: { type: String, required: true, index: true },
  role: { type: String, enum: ["guardian", "dependent", "adult_member", "trusted_contact"], required: true },
  relationship: { type: String, maxlength: 60 },
  purpose: { type: String, required: true, maxlength: 300 },
  requestedPermissions: { type: [String], default: [] },
  status: { type: String, enum: ["pending", "accepted", "rejected", "expired", "cancelled", "pending_review"], default: "pending", index: true },
  expiresAt: { type: Date, required: true, index: true },
  respondedAt: Date,
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });
invitationSchema.index({ inviteeUserId: 1, status: 1, expiresAt: 1 });
invitationSchema.index({ familyId: 1, inviteeUserId: 1 }, { unique: true, partialFilterExpression: { status: "pending" } });

const consentSchema = new Schema({
  familyId: { type: Schema.Types.ObjectId, ref: "Family", required: true, index: true },
  userId: { type: String, required: true, index: true },
  grantedToUserId: { type: String, required: true, index: true },
  relationship: { type: String, required: true },
  relationshipRole: { type: String, enum: ["guardian", "dependent", "adult_member", "trusted_contact"], default: "trusted_contact", index: true },
  purpose: { type: String, required: true, maxlength: 300 },
  permissions: { type: [String], default: [] },
  consentVersion: { type: String, required: true, default: "1.0" },
  version: { type: Number, default: 1 },
  authorizationMethod: { type: String, enum: ["authenticated_explicit_acceptance", "verified_guardian_review"], required: true },
  status: { type: String, enum: ["active", "pending_review", "revoked", "expired"], default: "active", index: true },
  grantedAt: { type: Date, default: Date.now },
  expiresAt: Date,
  expiryEnforcedAt: Date,
  revokedAt: Date,
  revokedBy: String,
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });
consentSchema.index({ familyId: 1, userId: 1, grantedToUserId: 1, status: 1 });



// A unique, durable slot reservation makes the 2/2 relationship caps safe
// under concurrent safeguarding approvals. One slot represents one active
// guardian/dependant relationship for the relevant person.
const relationshipSlotSchema = new Schema({
  kind: { type: String, enum: ["guardian_for_person", "dependant_for_guardian"], required: true },
  userId: { type: String, required: true },
  slot: { type: Number, min: 0, max: 1, required: true },
  membershipId: { type: Schema.Types.ObjectId, required: true },
  consentId: { type: Schema.Types.ObjectId, required: true },
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });
relationshipSlotSchema.index({ kind: 1, userId: 1, slot: 1 }, { unique: true });
relationshipSlotSchema.index({ membershipId: 1 }, { unique: true });

const checkInSchema = new Schema({
  familyId: { type: Schema.Types.ObjectId, ref: "Family", required: true, index: true },
  subjectUserId: { type: String, required: true, index: true },
  createdBy: { type: String, required: true },
  recipientUserIds: { type: [String], default: [] },
  title: { type: String, required: true, maxlength: 120 },
  expectedAt: { type: Date, required: true, index: true },
  gracePeriodMinutes: { type: Number, min: 0, max: 1440, default: 15 },
  escalationAfterMinutes: { type: Number, min: 5, max: 1440, default: 30 },
  status: { type: String, enum: ["scheduled", "confirmed", "missed", "cancelled", "resolved"], default: "scheduled", index: true },
  promptSentAt: Date,
  confirmedAt: Date,
  confirmedBy: String,
  escalatedAt: Date,
  acknowledgedAt: Date,
  acknowledgedBy: String,
  resolvedAt: Date,
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });
checkInSchema.index({ status: 1, expectedAt: 1 });

const safeguardingSchema = new Schema({
  familyId: { type: Schema.Types.ObjectId, ref: "Family", index: true },
  reporterUserId: { type: String, required: true, index: true },
  subjectUserId: String,
  category: { type: String, enum: ["unauthorized_access", "coercive_monitoring", "fraudulent_guardian", "relationship_dispute", "other"], required: true },
  description: { type: String, required: true, maxlength: 3000 },
  status: { type: String, enum: ["open", "under_review", "resolved", "dismissed"], default: "open", index: true },
  createdAt: { type: Date, default: Date.now },
  reviewedAt: Date,
  reviewedBy: String,
}, { versionKey: false });



const safeguardingReviewerGrantSchema = new Schema({
  reviewerUserId: { type: String, required: true, unique: true, index: true },
  grantedByUserId: { type: String, required: true },
  reason: { type: String, required: true, maxlength: 500 },
  active: { type: Boolean, default: true, index: true },
  grantedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  revokedAt: Date,
  revokedByUserId: String,
}, { versionKey: false });

const accessAuditSchema = new Schema({
  familyId: { type: Schema.Types.ObjectId, ref: "Family", index: true },
  actorUserId: { type: String, required: true, index: true },
  subjectUserId: String,
  action: { type: String, required: true, index: true },
  resourceId: String,
  metadata: { type: Schema.Types.Mixed, default: {} },
  createdAt: { type: Date, default: Date.now, index: true },
}, { versionKey: false });

export const Family: mongoose.Model<Record<string, any>> = mongoose.models.Family || mongoose.model("Family", familySchema);
export const FamilyMembership: mongoose.Model<Record<string, any>> = mongoose.models.FamilyMembership || mongoose.model("FamilyMembership", membershipSchema);
export const FamilyInvitation: mongoose.Model<Record<string, any>> = mongoose.models.FamilyInvitation || mongoose.model("FamilyInvitation", invitationSchema);
export const FamilyConsent: mongoose.Model<Record<string, any>> = mongoose.models.FamilyConsent || mongoose.model("FamilyConsent", consentSchema);
export const FamilyRelationshipSlot: mongoose.Model<Record<string, any>> = mongoose.models.FamilyRelationshipSlot || mongoose.model("FamilyRelationshipSlot", relationshipSlotSchema);
export const FamilyCheckIn: mongoose.Model<Record<string, any>> = mongoose.models.FamilyCheckIn || mongoose.model("FamilyCheckIn", checkInSchema);
export const SafeguardingReport: mongoose.Model<Record<string, any>> = mongoose.models.SafeguardingReport || mongoose.model("SafeguardingReport", safeguardingSchema);
export const SafeguardingReviewerGrant: mongoose.Model<Record<string, any>> = mongoose.models.SafeguardingReviewerGrant || mongoose.model("SafeguardingReviewerGrant", safeguardingReviewerGrantSchema);
export const FamilyAccessAudit: mongoose.Model<Record<string, any>> = mongoose.models.FamilyAccessAudit || mongoose.model("FamilyAccessAudit", accessAuditSchema);
