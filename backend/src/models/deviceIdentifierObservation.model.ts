import mongoose, { Schema } from 'mongoose';
const schema = new Schema({
  observationRef: { type: String, required: true, unique: true, index: true },
  deviceId: { type: Schema.Types.ObjectId, ref: 'Device', index: true },
  identifierType: { type: String, enum: ['imei1','imei2','serial_number','eid','meid','manufacturer_id'], required: true },
  identifierHash: { type: String, required: true, index: true },
  maskedValue: { type: String, required: true },
  captureMethod: { type: String, enum: ['manual_entry','camera_barcode','camera_qr','ocr_candidate','customer_supplied','authorized_oem_diagnostic','authorized_provider_response','os_api_reported','enterprise_management_channel','organization_import'], required: true },
  // Device enrollment provenance (optional; legacy observations remain valid without it).
  installationId: { type: String, index: true, sparse: true },
  provenanceAuthority: { type: String, enum: ['user_supplied','os_reported','authoritative'] },
  captureSource: { type: String, maxlength: 120 }, actorId: { type: String, required: true, index: true },
  organizationId: { type: Schema.Types.ObjectId, ref: 'InstitutionalPartner', index: true }, branchId: { type: Schema.Types.ObjectId, ref: 'InstitutionalBranch', index: true },
  repairJobId: { type: Schema.Types.ObjectId, ref: 'RepairJob', index: true }, inspectionId: { type: Schema.Types.ObjectId, ref: 'BusinessInspection', index: true },
  brand: String, model: String, capturedAt: { type: Date, required: true }, receivedAt: { type: Date, default: Date.now },
  validation: { type: String, enum: ['valid','invalid','not_applicable'], required: true }, verificationStatus: { type: String, enum: ['unverified','matched','conflict','unresolved','trusted_source'], default: 'unverified' },
  ocrConfidence: { type: Number, min: 0, max: 1 }, operatorConfirmed: { type: Boolean, default: false }, evidenceIds: [{ type: Schema.Types.ObjectId, ref: 'DeviceEvidence' }],
  conflictDeviceIds: [{ type: Schema.Types.ObjectId, ref: 'Device' }], reviewedBy: String, reviewedAt: Date, reviewDecision: { type: String, enum: ['linked','left_unresolved','rejected'] }, reviewNote: { type: String, maxlength: 1000 }, supersedesObservationId: { type: Schema.Types.ObjectId, ref: 'DeviceIdentifierObservation' }, idempotencyKey: { type: String, required: true },
}, { timestamps: true, versionKey: false });
schema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { organizationId: { $exists: true } } });
schema.index({ identifierHash: 1, identifierType: 1, createdAt: -1 });
export const DeviceIdentifierObservation: mongoose.Model<Record<string, any>> = mongoose.models.DeviceIdentifierObservation || mongoose.model('DeviceIdentifierObservation', schema);
