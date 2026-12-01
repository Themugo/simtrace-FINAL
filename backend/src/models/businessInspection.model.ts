import mongoose, { Schema } from "mongoose";

const opts = { timestamps: true, versionKey: false } as const;
const verificationSchema = new Schema({
  source: { type: String, enum: ["simtrace_internal"], default: "simtrace_internal" },
  result: { type: String, enum: ["no_adverse_record", "reported_lost", "reported_stolen", "suspicious", "disputed", "restricted", "incomplete", "unavailable", "invalid"], required: true },
  checkedAt: { type: Date, required: true },
  sourceRecordFound: { type: Boolean, required: true },
  deviceStatus: { type: String },
  ownershipVerification: { type: String },
  message: { type: String, required: true, maxlength: 500 },
  maskedIdentifier: { type: String, required: true },
}, { _id: false });

const inspectionSchema = new Schema({
  inspectionRef: { type: String, required: true, unique: true, index: true },
  creationIdempotencyKey: { type: String, required: true },
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  branchId: { type: Schema.Types.ObjectId, default: null, index: true },
  createdBy: { type: String, required: true, index: true },
  membershipId: { type: Schema.Types.ObjectId, ref: "InstitutionalMember", required: true },
  imeiHash: { type: String, required: true, index: true },
  matchedDeviceId: { type: Schema.Types.ObjectId, ref: "Device" },
  maskedImei: { type: String, required: true },
  deviceType: { type: String, enum: ["phone", "tablet", "laptop", "wearable", "other"], default: "phone" },
  brand: { type: String, maxlength: 100 },
  model: { type: String, maxlength: 120 },
  purpose: { type: String, required: true, maxlength: 300 },
  customerReference: { type: String, maxlength: 100 },
  transactionReference: { type: String, maxlength: 100 },
  status: { type: String, enum: ["draft", "verifying", "verified", "verification_failed", "completed", "cancelled"], default: "draft", index: true },
  verification: { type: verificationSchema },
  incidentSnapshot: { type: [Schema.Types.Mixed], default: [] },
  sourceCoverage: { type: [String], default: ["simtrace_internal"] },
  usageLedgerId: { type: Schema.Types.ObjectId, ref: "BusinessInspectionUsage" },
  completedAt: Date,
}, opts);
inspectionSchema.index({ organizationId: 1, creationIdempotencyKey: 1 }, { unique: true });
inspectionSchema.index({ organizationId: 1, createdAt: -1 });
inspectionSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
inspectionSchema.index({ organizationId: 1, imeiHash: 1, createdAt: -1 });

const usageSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  userId: { type: String, required: true },
  inspectionId: { type: Schema.Types.ObjectId, ref: "BusinessInspection", required: true },
  operation: { type: String, enum: ["verification"], default: "verification" },
  day: { type: String, required: true },
  units: { type: Number, default: 1, min: 1 },
  idempotencyKey: { type: String, required: true },
  outcome: { type: String, enum: ["consumed", "reversed"], default: "consumed" },
}, opts);
usageSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true });
usageSchema.index({ organizationId: 1, day: 1, outcome: 1 });

const caseSchema = new Schema({
  caseRef: { type: String, required: true, unique: true, index: true },
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  inspectionId: { type: Schema.Types.ObjectId, ref: "BusinessInspection", required: true, index: true },
  type: { type: String, enum: ["reported_lost", "reported_stolen", "suspicious", "disputed", "restricted", "manual_review"], required: true },
  severity: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium" },
  status: { type: String, enum: ["open", "in_review", "resolved", "closed"], default: "open", index: true },
  assignedTo: String,
  notes: [{ authorId: String, body: { type: String, maxlength: 2000 }, createdAt: { type: Date, default: Date.now } }],
  resolution: { type: String, maxlength: 1000 },
  closedAt: Date,
  createdBy: String,
}, opts);
caseSchema.index({ organizationId: 1, inspectionId: 1 }, { unique: true });
caseSchema.index({ organizationId: 1, status: 1, createdAt: -1 });

const dailyUsageSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true },
  day: { type: String, required: true },
  used: { type: Number, min: 0, default: 0 },
  updatedAt: { type: Date, default: Date.now },
}, opts);
dailyUsageSchema.index({ organizationId: 1, day: 1 }, { unique: true });

const reportSchema = new Schema({
  reportRef: { type: String, required: true, unique: true, index: true },
  organizationId: { type: Schema.Types.ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  inspectionId: { type: Schema.Types.ObjectId, ref: "BusinessInspection", required: true, index: true },
  generatedBy: String,
  snapshot: { type: Schema.Types.Mixed, required: true },
  version: { type: Number, default: 1 },
}, opts);
reportSchema.index({ organizationId: 1, createdAt: -1 });

export const BusinessInspection: mongoose.Model<Record<string, any>> = mongoose.models.BusinessInspection || mongoose.model("BusinessInspection", inspectionSchema);
export const BusinessInspectionUsage: mongoose.Model<Record<string, any>> = mongoose.models.BusinessInspectionUsage || mongoose.model("BusinessInspectionUsage", usageSchema);
export const BusinessInspectionCase: mongoose.Model<Record<string, any>> = mongoose.models.BusinessInspectionCase || mongoose.model("BusinessInspectionCase", caseSchema);
export const BusinessInspectionDailyUsage: mongoose.Model<Record<string, any>> = mongoose.models.BusinessInspectionDailyUsage || mongoose.model("BusinessInspectionDailyUsage", dailyUsageSchema);
export const BusinessInspectionReport: mongoose.Model<Record<string, any>> = mongoose.models.BusinessInspectionReport || mongoose.model("BusinessInspectionReport", reportSchema);
