import mongoose, { Schema, Document } from "mongoose";

export type AICapability = "incident_summary" | "device_event_analysis" | "location_summary" | "evidence_summary" | "family_safety_summary" | "institutional_request_summary" | "operational_summary";
export type AIRisk = "low" | "medium" | "high";
export type AIValidationState = "pending_validation" | "validated" | "validated_with_warnings" | "rejected" | "insufficient_evidence" | "requires_human_review" | "failed";
export type AIReviewState = "not_required" | "pending" | "accepted" | "rejected" | "more_information_required" | "escalated";

export interface AIObservation {
  kind: "source_fact" | "derived_observation" | "hypothesis" | "missing_information" | "recommendation";
  text: string;
  sourceRefs: string[];
  truthState: "OBSERVED" | "REPORTED" | "DERIVED" | "INFERRED" | "UNKNOWN";
}

export interface IAIExecution extends Document {
  organizationId?: string;
  requesterId: string;
  capability: AICapability;
  purpose: string;
  sourceType: string;
  sourceId: string;
  sourceReferences: Array<{ type: string; id: string; label?: string; version?: string }>;
  provider: string;
  modelName: string;
  promptVersion: string;
  risk: AIRisk;
  status: "completed" | "failed";
  validationState: AIValidationState;
  validationMessages: string[];
  reviewState: AIReviewState;
  summary: string;
  observations: AIObservation[];
  confidence: { kind: "heuristic" | "calibrated_probability" | "not_applicable"; value?: number; label: string };
  limitations: string[];
  disposition?: string;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const sourceReferenceSchema = new Schema({
  type: { type: String, required: true, maxlength: 60 },
  id: { type: String, required: true, maxlength: 160 },
  label: { type: String, maxlength: 180 },
  version: { type: String, maxlength: 80 },
}, { _id: false });

const observationSchema = new Schema({
  kind: { type: String, enum: ["source_fact", "derived_observation", "hypothesis", "missing_information", "recommendation"], required: true },
  text: { type: String, required: true, maxlength: 1200 },
  sourceRefs: { type: [String], default: [] },
  truthState: { type: String, enum: ["OBSERVED", "REPORTED", "DERIVED", "INFERRED", "UNKNOWN"], required: true },
}, { _id: false });

const schema = new Schema<IAIExecution>({
  organizationId: { type: String, index: true },
  requesterId: { type: String, required: true, index: true },
  capability: { type: String, enum: ["incident_summary", "device_event_analysis", "location_summary", "evidence_summary", "family_safety_summary", "institutional_request_summary", "operational_summary"], required: true, index: true },
  purpose: { type: String, required: true, maxlength: 80 },
  sourceType: { type: String, required: true, maxlength: 60 },
  sourceId: { type: String, required: true, maxlength: 160 },
  sourceReferences: { type: [sourceReferenceSchema], default: [] },
  provider: { type: String, required: true, default: "SIMTRACE_RULE_ENGINE" },
  modelName: { type: String, required: true, default: "simtrace-explainable-rules" },
  promptVersion: { type: String, required: true, default: "ruleset-1.0.0" },
  risk: { type: String, enum: ["low", "medium", "high"], required: true, index: true },
  status: { type: String, enum: ["completed", "failed"], required: true, default: "completed" },
  validationState: { type: String, enum: ["pending_validation", "validated", "validated_with_warnings", "rejected", "insufficient_evidence", "requires_human_review", "failed"], required: true, index: true },
  validationMessages: { type: [String], default: [] },
  reviewState: { type: String, enum: ["not_required", "pending", "accepted", "rejected", "more_information_required", "escalated"], required: true, index: true },
  summary: { type: String, required: true, maxlength: 4000 },
  observations: { type: [observationSchema], default: [] },
  confidence: { kind: { type: String, enum: ["heuristic", "calibrated_probability", "not_applicable"], required: true }, value: { type: Number, min: 0, max: 1 }, label: { type: String, required: true, maxlength: 180 } },
  limitations: { type: [String], default: [] },
  disposition: { type: String, maxlength: 80 },
  idempotencyKey: { type: String, maxlength: 128 },
}, { timestamps: true, versionKey: false, collection: "ai_executions" });

schema.index({ organizationId: 1, createdAt: -1 });
schema.index({ requesterId: 1, createdAt: -1 });
schema.index({ organizationId: 1, requesterId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });

export const AIExecutionModel = (mongoose.models.AIExecution as mongoose.Model<IAIExecution>) || mongoose.model<IAIExecution>("AIExecution", schema);
