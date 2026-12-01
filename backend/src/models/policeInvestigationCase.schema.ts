import { Schema, type Document, type Types } from "mongoose";
export type InvestigationCaseStatus =
  | "SUBMITTED" | "AWAITING_SUPERVISORY_REVIEW" | "ACCEPTED" | "ASSIGNED"
  | "ACTIVE" | "AWAITING_EVIDENCE" | "ESCALATED" | "ON_HOLD" | "CLOSED" | "REOPENED";
export interface IPoliceInvestigationCase extends Document {
  caseId: string;
  caseReference: string;
  authorityId: string;
  originatingUnitId: string;
  assignedUnitId: string;
  assignedOfficerId?: string;
  supervisingOfficerId?: string;
  /** @deprecated Provider ObjectId retained only for historical compatibility; never populate across databases. */
  sourceIncidentId?: Types.ObjectId;
  /** @deprecated Provider ObjectId retained only for historical compatibility; never populate across databases. */
  canonicalDeviceId?: Types.ObjectId;
  /** Opaque authority-side reference issued by the authorized canonical resolver. */
  sourceIncidentReference?: string;
  /** Opaque authority-side reference issued by the authorized canonical resolver. */
  canonicalDeviceReference?: string;
  sourceSystem?: string;
  sourceRecordVersion?: string;
  sourceVerifiedAt?: Date;
  category: "REPORTED_LOST" | "REPORTED_THEFT" | "DEVICE_RECOVERY" | "OWNERSHIP_DISPUTE" | "DEVICE_FRAUD" | "OTHER";
  status: InvestigationCaseStatus;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  purpose: string;
  summary: string;
  openedByOfficerId: string;
  openedAt: Date;
  lastActivityAt: Date;
  closureReason?: string;
  closedByOfficerId?: string;
  closedAt?: Date;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}
export const schema = new Schema<IPoliceInvestigationCase>({
  caseId: { type: String, required: true, unique: true },
  caseReference: { type: String, required: true, unique: true, immutable: true },
  authorityId: { type: String, required: true, index: true },
  originatingUnitId: { type: String, required: true, index: true },
  assignedUnitId: { type: String, required: true, index: true },
  assignedOfficerId: { type: String, index: true },
  supervisingOfficerId: { type: String },
  // Legacy provider ObjectIds are retained for historical records only. New cases
  // must use opaque references; no cross-database populate() is permitted.
  sourceIncidentId: { type: Schema.Types.ObjectId, required: false, select: false },
  canonicalDeviceId: { type: Schema.Types.ObjectId, required: false, select: false },
  sourceIncidentReference: { type: String, maxlength: 128, index: true },
  canonicalDeviceReference: { type: String, maxlength: 128, index: true },
  sourceSystem: { type: String, maxlength: 80 },
  sourceRecordVersion: { type: String, maxlength: 128 },
  sourceVerifiedAt: Date,
  category: { type: String, enum: ["REPORTED_LOST", "REPORTED_THEFT", "DEVICE_RECOVERY", "OWNERSHIP_DISPUTE", "DEVICE_FRAUD", "OTHER"], required: true },
  status: { type: String, enum: ["SUBMITTED", "AWAITING_SUPERVISORY_REVIEW", "ACCEPTED", "ASSIGNED", "ACTIVE", "AWAITING_EVIDENCE", "ESCALATED", "ON_HOLD", "CLOSED", "REOPENED"], required: true, default: "SUBMITTED", index: true },
  priority: { type: String, enum: ["LOW", "NORMAL", "HIGH", "URGENT"], default: "NORMAL" },
  purpose: { type: String, required: true, maxlength: 500 },
  summary: { type: String, required: true, maxlength: 2000 },
  openedByOfficerId: { type: String, required: true },
  openedAt: { type: Date, required: true },
  lastActivityAt: { type: Date, required: true, index: true },
  closureReason: { type: String, maxlength: 1000 },
  closedByOfficerId: String,
  closedAt: Date,
  version: { type: Number, required: true, default: 1 },
}, { timestamps: true, strict: "throw", collection: "police_investigation_cases" });
schema.index({ authorityId: 1, sourceIncidentId: 1 }, { unique: true, sparse: true });
schema.index({ authorityId: 1, sourceIncidentReference: 1 }, { unique: true, partialFilterExpression: { sourceIncidentReference: { $type: "string" } } });
schema.index({ authorityId: 1, assignedUnitId: 1, status: 1, lastActivityAt: -1 });
schema.index({ authorityId: 1, assignedOfficerId: 1, status: 1, lastActivityAt: -1 });
export interface IPoliceInvestigationEvent extends Document {
  eventId: string;
  caseId: string;
  authorityId: string;
  eventType: string;
  actorOfficerId: string;
  actorUnitId: string;
  fromStatus?: string;
  toStatus?: string;
  reason: string;
  sourceRecordId?: string;
  idempotencyKey: string;
  occurredAt: Date;
}
export const eventSchema = new Schema<IPoliceInvestigationEvent>({
  eventId: { type: String, required: true, unique: true },
  caseId: { type: String, required: true, index: true },
  authorityId: { type: String, required: true, index: true },
  eventType: { type: String, required: true },
  actorOfficerId: { type: String, required: true },
  actorUnitId: { type: String, required: true },
  fromStatus: String,
  toStatus: String,
  reason: { type: String, required: true, maxlength: 1000 },
  sourceRecordId: String,
  idempotencyKey: { type: String, required: true, maxlength: 128 },
  occurredAt: { type: Date, required: true },
}, { timestamps: false, strict: "throw", collection: "police_investigation_events" });
eventSchema.index({ caseId: 1, occurredAt: 1, eventId: 1 });
eventSchema.index({ authorityId: 1, idempotencyKey: 1 }, { unique: true });
