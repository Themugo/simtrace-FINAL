import mongoose, { Schema, Document, Types } from "mongoose";

export type DeviceStatus =
  | "pending_registration" | "pending_verification" | "active" | "suspended"
  | "stolen" | "lost" | "recovery_in_progress" | "recovered"
  | "blacklisted" | "inactive" | "ownership_transfer_pending" | "transferred"
  | "removed" | "revoked";

export type OwnershipVerificationStatus =
  | "not_submitted" | "pending_manual_review" | "verified" | "rejected" | "expired";

export interface IDevice extends Document {
  imei: string; // Internal legacy compatibility field. Never return through API.
  imeiHash?: string;
  serialNumber?: string;
  make?: string;
  category?: "phone" | "tablet" | "laptop" | "wearable" | "other";
  deviceName?: string;
  nickname?: string;
  deviceType?: string;
  phoneNumber?: string; // Legacy compatibility only; never returned by the new API.
  owner?: Types.ObjectId | null;
  status: DeviceStatus;
  ownershipVerificationStatus: OwnershipVerificationStatus;
  ownershipVerificationMethod?: string;
  ownershipVerifiedAt?: Date;
  verificationRequests: Array<{
    method: string;
    status: "pending_manual_review" | "verified" | "rejected" | "expired";
    evidenceReference?: string;
    evidenceIds?: Types.ObjectId[];
    submittedAt: Date;
    expiresAt?: Date;
    assignedReviewerId?: Types.ObjectId;
    reviewedBy?: Types.ObjectId;
    reviewedAt?: Date;
    rejectionReason?: string;
  }>;
  ownershipHistory: Array<{
    action: string;
    fromOwnerId?: Types.ObjectId;
    toOwnerId?: Types.ObjectId;
    actorId: Types.ObjectId;
    method: string;
    note?: string;
    occurredAt: Date;
  }>;
  authorizedManagers: Array<{
    userId: Types.ObjectId;
    relationship: "family" | "organization" | "caregiver" | "other";
    organizationId?: Types.ObjectId;
    scopes: Array<"view" | "manage">;
    grantedBy: Types.ObjectId;
    grantedAt: Date;
    expiresAt?: Date;
    revokedAt?: Date;
  }>;
  registrationSource?: "web" | "mobile" | "admin" | "migration";
  associationStatus?: "associated" | "unassigned" | "revoked";
  locked?: boolean;
  securityHold?: boolean;
  activeDisputeId?: Types.ObjectId;
  evidenceRetentionClaimId?: Types.ObjectId;
  deviceKey?: string;
  fingerprint?: {
    networkMac?: string;
    bluetoothMac?: string;
    screenRes?: string;
    osVersion?: string;
    buildId?: string;
  };
  lastSeen?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const verificationRequestSchema = new Schema({
  method: { type: String, required: true, enum: ["purchase_receipt", "manufacturer", "carrier", "organization_assignment", "admin_review", "owner_transfer_confirmed", "other"] },
  status: { type: String, required: true, enum: ["pending_manual_review", "verified", "rejected", "expired"], default: "pending_manual_review" },
  evidenceReference: { type: String, maxlength: 500 },
  evidenceIds: [{ type: Schema.Types.ObjectId, ref: "DeviceEvidence" }],
  submittedAt: { type: Date, default: Date.now },
  expiresAt: Date,
  assignedReviewerId: { type: Schema.Types.ObjectId, ref: "User" },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
  reviewedAt: Date,
  rejectionReason: { type: String, maxlength: 500 },
}, { _id: true });

const ownershipHistorySchema = new Schema({
  action: { type: String, required: true, maxlength: 80 },
  fromOwnerId: { type: Schema.Types.ObjectId, ref: "User" },
  toOwnerId: { type: Schema.Types.ObjectId, ref: "User" },
  actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  method: { type: String, required: true, maxlength: 80 },
  note: { type: String, maxlength: 500 },
  occurredAt: { type: Date, default: Date.now },
}, { _id: false });

const managerSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  relationship: { type: String, enum: ["family", "organization", "caregiver", "other"], required: true },
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization" },
  scopes: [{ type: String, enum: ["view", "manage"] }],
  grantedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  grantedAt: { type: Date, default: Date.now },
  expiresAt: Date,
  revokedAt: Date,
}, { _id: true });

const deviceSchema = new Schema<IDevice>({
  imei: { type: String, required: true, unique: true, index: true,  },
  imeiHash: { type: String, unique: true, sparse: true,  },
  serialNumber: { type: String, trim: true, maxlength: 120,  },
  make: { type: String, trim: true, maxlength: 100 },
  model: { type: String, alias: "deviceModel", trim: true, maxlength: 120 },
  category: { type: String, enum: ["phone", "tablet", "laptop", "wearable", "other"], default: "phone" },
  deviceName: { type: String, trim: true, maxlength: 120 },
  nickname: { type: String, trim: true, maxlength: 80 },
  deviceType: { type: String, trim: true, maxlength: 40 },
  phoneNumber: { type: String,  },
  owner: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
  status: {
    type: String,
    enum: ["pending_registration", "pending_verification", "active", "suspended", "stolen", "lost", "recovery_in_progress", "recovered", "blacklisted", "inactive", "ownership_transfer_pending", "transferred", "removed", "revoked"],
    default: "pending_verification",
    index: true,
  },
  ownershipVerificationStatus: {
    type: String,
    enum: ["not_submitted", "pending_manual_review", "verified", "rejected", "expired"],
    default: "not_submitted",
    index: true,
  },
  ownershipVerificationMethod: { type: String },
  ownershipVerifiedAt: Date,
  verificationRequests: { type: [verificationRequestSchema], default: [] },
  ownershipHistory: { type: [ownershipHistorySchema], default: [] },
  authorizedManagers: { type: [managerSchema], default: [] },
  registrationSource: { type: String, enum: ["web", "mobile", "admin", "migration"], default: "web" },
  associationStatus: { type: String, enum: ["associated", "unassigned", "revoked"], default: "associated" },
  locked: { type: Boolean, default: false },
  securityHold: { type: Boolean, default: false, index: true },
  activeDisputeId: { type: Schema.Types.ObjectId, ref: "DeviceDispute" },
  evidenceRetentionClaimId: { type: Schema.Types.ObjectId, ref: "DeviceEvidence" },
  updatedAt: { type: Date },
  deviceKey: { type: String, index: true, sparse: true,  },
  fingerprint: {
    networkMac: String,
    bluetoothMac: String,
    screenRes: String,
    osVersion: String,
    buildId: String,
  },
  lastSeen: Date,
  createdAt: { type: Date, default: Date.now },
} as any, {
  timestamps: true,
  collection: "devices",
  minimize: false,
});

deviceSchema.index({ owner: 1, status: 1 });
deviceSchema.index({ owner: 1, createdAt: -1 });
deviceSchema.index({ status: 1, ownershipVerificationStatus: 1 });
deviceSchema.index({ "authorizedManagers.userId": 1, "authorizedManagers.revokedAt": 1 });

export const Device = (mongoose.models.Device as mongoose.Model<IDevice>) ||
  mongoose.model<IDevice>("Device", deviceSchema);

export default Device;
