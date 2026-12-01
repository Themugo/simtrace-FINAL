import mongoose, { Schema, Document } from "mongoose";

export type AIExecutionReviewDecision = "accept" | "reject" | "request_more_information" | "escalate";
export interface IAIExecutionReview extends Document {
  executionId: string;
  organizationId?: string;
  reviewerId: string;
  requesterId: string;
  decision: AIExecutionReviewDecision;
  notes: string;
  originalOutputHash: string;
  createdAt: Date;
}

const schema = new Schema<IAIExecutionReview>({
  executionId: { type: String, required: true, index: true },
  organizationId: { type: String, index: true },
  reviewerId: { type: String, required: true, index: true },
  requesterId: { type: String, required: true, index: true },
  decision: { type: String, enum: ["accept", "reject", "request_more_information", "escalate"], required: true },
  notes: { type: String, required: true, maxlength: 3000 },
  originalOutputHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  createdAt: { type: Date, default: Date.now, immutable: true, index: true },
}, { versionKey: false, collection: "ai_execution_reviews" });
schema.index({ organizationId: 1, executionId: 1, createdAt: -1 });
export const AIExecutionReviewModel = (mongoose.models.AIExecutionReview as mongoose.Model<IAIExecutionReview>) || mongoose.model<IAIExecutionReview>("AIExecutionReview", schema);
