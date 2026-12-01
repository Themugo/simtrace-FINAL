import mongoose, { Schema } from 'mongoose';

const repairerReportArtifactSchema = new Schema({
  reportRef: { type: String, required: true, unique: true, index: true },
  organizationId: { type: Schema.Types.ObjectId, ref: 'InstitutionalPartner', required: true, index: true },
  branchId: { type: Schema.Types.ObjectId, ref: 'InstitutionalBranch', default: null, index: true },
  repairJobId: { type: Schema.Types.ObjectId, ref: 'RepairJob', required: true, index: true },
  reportType: { type: String, enum: ['intake','repair_history','completion','handover','audit_chronology'], required: true },
  storageKey: { type: String, required: true, unique: true },
  sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  sizeBytes: { type: Number, required: true, min: 1 },
  generatedBy: { type: String, required: true },
  status: { type: String, enum: ['available','expired','deleted'], default: 'available', index: true }
}, { timestamps: true, versionKey: false });
repairerReportArtifactSchema.index({ organizationId: 1, branchId: 1, createdAt: -1 });
export const RepairerReportArtifact: mongoose.Model<Record<string, any>> = mongoose.models.RepairerReportArtifact || mongoose.model('RepairerReportArtifact', repairerReportArtifactSchema);
