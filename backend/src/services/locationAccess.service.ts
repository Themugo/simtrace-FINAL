import { Types } from "mongoose";
import { LocationConsent, TrackingSession, LocationAccessAudit } from "../models/location.model.js";

export async function revokeDeviceLocationAccess(
  deviceId: Types.ObjectId | string,
  actorId: Types.ObjectId | string,
  reason: string,
  action = "DEVICE_OWNERSHIP_CHANGED_LOCATION_ACCESS_REVOKED",
): Promise<void> {
  const deviceObjectId = typeof deviceId === "string" ? new Types.ObjectId(deviceId) : deviceId;
  const actorObjectId = typeof actorId === "string" ? new Types.ObjectId(actorId) : actorId;
  const now = new Date();
  await TrackingSession.updateMany(
    { deviceId: deviceObjectId, status: { $in: ["ACTIVE", "PAUSED"] } },
    { $set: { status: "REVOKED", stoppedAt: now, stopReason: reason } },
  );
  const consents = await LocationConsent.find({ deviceId: deviceObjectId, status: "GRANTED" });
  for (const consent of consents) {
    consent.status = "REVOKED";
    consent.revokedAt = now;
    consent.revokedBy = actorObjectId;
    consent.history.push({ state: "REVOKED", actorId: actorObjectId, at: now, reason });
    await consent.save();
  }
  await LocationAccessAudit.create({
    actorId: actorObjectId, deviceId: deviceObjectId, action,
    purpose: "ownership_access_reconciliation", outcome: "success",
    metadata: { reason: reason.slice(0, 500), revokedConsentCount: consents.length },
  });
}


export async function pauseDeviceLocationSessions(
  deviceId: Types.ObjectId | string,
  actorId: Types.ObjectId | string,
  reason: string,
): Promise<void> {
  const deviceObjectId = typeof deviceId === "string" ? new Types.ObjectId(deviceId) : deviceId;
  const actorObjectId = typeof actorId === "string" ? new Types.ObjectId(actorId) : actorId;
  const result = await TrackingSession.updateMany(
    { deviceId: deviceObjectId, status: "ACTIVE" },
    { $set: { status: "PAUSED", stopReason: reason } },
  );
  await LocationAccessAudit.create({
    actorId: actorObjectId, deviceId: deviceObjectId, action: "DEVICE_LOCATION_SESSIONS_PAUSED",
    purpose: "ownership_transfer", outcome: "success",
    metadata: { reason: reason.slice(0, 500), pausedSessionCount: result.modifiedCount },
  });
}


export async function revokeRecoveryLocationAccess(
  deviceId: Types.ObjectId | string,
  actorId: Types.ObjectId | string,
  reason: string,
): Promise<void> {
  const deviceObjectId = typeof deviceId === "string" ? new Types.ObjectId(deviceId) : deviceId;
  const actorObjectId = typeof actorId === "string" ? new Types.ObjectId(actorId) : actorId;
  const now = new Date();
  await TrackingSession.updateMany(
    { deviceId: deviceObjectId, purpose: "lost_device_recovery", status: { $in: ["ACTIVE", "PAUSED"] } },
    { $set: { status: "REVOKED", stoppedAt: now, stopReason: reason } },
  );
  const consents = await LocationConsent.find({
    deviceId: deviceObjectId, purpose: "lost_device_recovery", status: "GRANTED",
  });
  for (const consent of consents) {
    consent.status = "REVOKED";
    consent.revokedAt = now;
    consent.revokedBy = actorObjectId;
    consent.history.push({ state: "REVOKED", actorId: actorObjectId, at: now, reason });
    await consent.save();
  }
  await LocationAccessAudit.create({
    actorId: actorObjectId, deviceId: deviceObjectId, action: "RECOVERY_LOCATION_ACCESS_REVOKED",
    purpose: "lost_device_recovery", outcome: "success",
    metadata: { reason: reason.slice(0, 500), revokedConsentCount: consents.length },
  });
}
