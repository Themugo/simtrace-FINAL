import mongoose, { Schema } from "mongoose";

const preferencesSchema = new Schema({
  userId: { type: String, required: true, unique: true, index: true },
  displayName: { type: String, maxlength: 100 },
  language: { type: String, default: "en" },
  timezone: { type: String, default: "Africa/Nairobi" },
  preferredChannel: { type: String, enum: ["in_app", "push", "sms", "email"], default: "in_app" },
  notificationChannels: { inApp: { type: Boolean, default: true }, push: { type: Boolean, default: true }, sms: { type: Boolean, default: false }, email: { type: Boolean, default: true } },
  quietHours: { enabled: { type: Boolean, default: false }, start: { type: String, default: "22:00" }, end: { type: String, default: "07:00" } },
  privacy: { profileVisibility: { type: String, enum: ["private", "family"], default: "private" }, shareActivity: { type: Boolean, default: false }, locationSharingDefault: { type: String, enum: ["off", "ask_each_time"], default: "off" } },
  emergency: { panicEnabled: { type: Boolean, default: true }, notifyGuardians: { type: Boolean, default: true }, escalationEnabled: { type: Boolean, default: true } },
  updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });

const incidentSchema = new Schema({
  incidentRef: { type: String, required: true, unique: true, index: true },
  idempotencyKey: { type: String, required: true, unique: true, index: true },
  type: { type: String, enum: ["panic", "missing_person", "attack", "stolen_phone", "lost_phone", "other_emergency"], required: true, index: true },
  subjectUserId: { type: String, required: true, index: true },
  reporterUserId: { type: String, required: true, index: true },
  reporterRelationshipId: String,
  authorizationBasis: { type: String, enum: ["self", "active_guardian_emergency_assistance"], required: true },
  description: { type: String, maxlength: 3000, default: "" },
  deviceId: String,
  location: { latitude: Number, longitude: Number, accuracyM: Number, capturedAt: Date },
  status: { type: String, enum: ["submitted", "triage", "assigned", "in_progress", "awaiting_information", "resolved", "closed", "rejected"], default: "submitted", index: true },
  acknowledgedBy: [String],
  timeline: [{ action: String, actorUserId: String, at: Date, note: String }],
  createdAt: { type: Date, default: Date.now, index: true },
  updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });
incidentSchema.index({ subjectUserId: 1, createdAt: -1 });
incidentSchema.index({ reporterUserId: 1, createdAt: -1 });

export const PersonalPreferences: mongoose.Model<Record<string, any>> = mongoose.models.PersonalPreferences || mongoose.model("PersonalPreferences", preferencesSchema);
export const PersonalSafetyIncident: mongoose.Model<Record<string, any>> = mongoose.models.PersonalSafetyIncident || mongoose.model("PersonalSafetyIncident", incidentSchema);
