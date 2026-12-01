import mongoose, { Schema, Document } from "mongoose";

/**
 * Single canonical AuditLog model.
 *
 * Historically two schemas were registered under the same model name:
 *  - this file (domain audit: userId/action/resource/resourceId/ipAddress/deviceInfo/metadata), and
 *  - backend/db/index.ts (HTTP audit: method/path/success/statusCode/ip/userAgent/timestamp).
 * Whichever module loaded first won, so the other writer either failed validation at
 * runtime (device routes returned 503 DEVICE_AUDIT_UNAVAILABLE) or crashed with
 * OverwriteModelError. This schema is the union of both shapes; db/index.ts re-exports it.
 */
export interface IAuditLog extends Document {
  userId?: unknown;
  action: string;
  resource: string;
  resourceId?: string;
  // Domain-audit fields
  ipAddress?: string;
  deviceInfo?: string;
  // HTTP-audit fields (legacy middleware)
  method?: string;
  path?: string;
  ip?: string;
  userAgent?: string;
  statusCode?: number;
  success?: boolean;
  errorMessage?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
  timestamp?: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    // Mixed: legacy HTTP audit stores ObjectId, domain audit stores the string account id.
    userId: { type: Schema.Types.Mixed, index: true },
    action: { type: String, required: true, index: true },
    resource: { type: String, required: true, index: true },
    resourceId: { type: String },
    ipAddress: { type: String },
    deviceInfo: { type: String },
    method: { type: String },
    path: { type: String },
    ip: { type: String },
    userAgent: { type: String },
    statusCode: { type: Number },
    success: { type: Boolean },
    errorMessage: { type: String },
    metadata: { type: Schema.Types.Mixed },
    createdAt: { type: Date, default: Date.now, index: true },
    timestamp: { type: Date },
  },
  { timestamps: false, collection: "auditlogs" }
);

// Legacy HTTP audit records carried a 1-year TTL on `timestamp`. Preserve that retention
// for HTTP audit records only; domain/security audit records (no `method`) do not get a
// `timestamp` and therefore are not subject to the TTL.
auditLogSchema.pre("validate", function setLegacyTimestamp(next) {
  if (this.method && !this.timestamp) this.timestamp = new Date();
  next();
});
auditLogSchema.index({ userId: 1, timestamp: -1 });
auditLogSchema.index({ resource: 1, timestamp: -1 });
auditLogSchema.index({ action: 1, timestamp: -1 });
auditLogSchema.index({ timestamp: -1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 });
auditLogSchema.index({ resource: 1, resourceId: 1, createdAt: -1 });

export const AuditLog = (mongoose.models.AuditLog as mongoose.Model<IAuditLog>) ||
  mongoose.model<IAuditLog>("AuditLog", auditLogSchema);
