/** Production wiring of the recovery network onto MongoDB and the existing platform services. */
import crypto from "node:crypto";
import { Types } from "mongoose";
import { AppError } from "../../utils/AppError.js";
import { Device } from "../../models/device.model.js";
import { LostDeviceReport } from "../../models/lostDeviceReport.model.js";
import { AuditLog } from "../../models/auditLog.model.js";
import { DeviceRecoveryProfile } from "../../models/deviceRecoveryProfile.model.js";
import { DetectionScanner } from "../../models/detectionScanner.model.js";
import { BeaconTokenIndex, DeviceBeaconCredential } from "../../models/deviceBeaconCredential.model.js";
import { DeviceDetectionObservation } from "../../models/deviceDetectionObservation.model.js";
import { RecoverySighting } from "../../models/recoverySighting.model.js";
import { MongooseCollection } from "../enrollment/store.js";
import { productionEnrollmentDeps } from "../enrollment/wiring.js";
import { enqueueNotification } from "../notification.service.js";
import { decryptCoordinates, encryptCoordinates } from "../locationEncryption.service.js";
import { defaultRecoveryNetworkConfig, type RecoveryCaseSummary, type RecoveryDeviceSummary, type RecoveryNetworkDeps } from "./context.js";
import { loadBeaconKeyProvider, type BeaconKeyProvider } from "./keyProvider.js";

const ACTIVE_CASE_STATUSES = ["ACTIVE", "UNDER_REVIEW", "RECOVERY_REPORTED", "AWAITING_OWNER_CONFIRMATION", "ESCALATED"];
const DEVICE_FIELDS = "owner status make model deviceName ownershipVerificationStatus";

function summarizeDevice(device: any): RecoveryDeviceSummary {
  return {
    id: String(device._id), ownerId: device.owner ? String(device.owner) : null, status: device.status,
    ownershipVerificationStatus: device.ownershipVerificationStatus, make: device.make, model: device.model, deviceName: device.deviceName,
  };
}

export function summarizeCase(report: any): RecoveryCaseSummary {
  return {
    id: String(report._id), caseReference: report.caseReference, deviceId: String(report.deviceId), ownerId: String(report.verifiedOwnerId),
    status: report.status, active: report.active === true && ACTIVE_CASE_STATUSES.includes(report.status),
    activatedAt: new Date(report.createdAt), closedAt: report.closedAt ? new Date(report.closedAt) : undefined,
    assignedReviewerId: report.assignedReviewerId ? String(report.assignedReviewerId) : undefined,
    legalHold: report.legalHold?.active === true, networkSearchEnabled: report.networkSearch?.enabled === true,
  };
}

let cachedKeys: BeaconKeyProvider | undefined;
function productionKeys(): BeaconKeyProvider {
  if (cachedKeys) return cachedKeys;
  try {
    cachedKeys = loadBeaconKeyProvider();
    return cachedKeys;
  } catch (error) {
    throw new AppError("The recovery network is not available: its key provider is not configured.", 503, "RECOVERY_KEY_PROVIDER_UNAVAILABLE", { detail: (error as Error).message });
  }
}

export function recoveryKeyProviderConfigured(): boolean {
  try { productionKeys(); return true; } catch { return false; }
}

let cached: RecoveryNetworkDeps | undefined;

export function productionRecoveryNetworkDeps(): RecoveryNetworkDeps {
  if (cached) return cached;
  cached = {
    profiles: new MongooseCollection(DeviceRecoveryProfile),
    scanners: new MongooseCollection(DetectionScanner),
    credentials: new MongooseCollection(DeviceBeaconCredential),
    tokenIndex: new MongooseCollection(BeaconTokenIndex),
    observations: new MongooseCollection(DeviceDetectionObservation as any),
    sightings: new MongooseCollection(RecoverySighting),
    enrollment: productionEnrollmentDeps,
    devices: {
      async getById(id) {
        if (!Types.ObjectId.isValid(id)) return null;
        const device = await Device.findById(id).select(DEVICE_FIELDS).lean();
        return device ? summarizeDevice(device) : null;
      },
      async listOwned(ownerId) {
        if (!Types.ObjectId.isValid(ownerId)) return [];
        const devices = await Device.find({ owner: new Types.ObjectId(ownerId), status: { $nin: ["removed", "transferred"] } }).select(DEVICE_FIELDS).limit(100).lean();
        return devices.map(summarizeDevice);
      },
      async identifierHashMatches(deviceId, identifierHash) {
        if (!Types.ObjectId.isValid(deviceId) || !/^[a-f0-9]{64}$/.test(identifierHash)) return false;
        const device = await Device.findById(deviceId).select("imeiHash").lean();
        const stored = (device as any)?.imeiHash;
        if (typeof stored !== "string" || stored.length !== identifierHash.length) return false;
        return crypto.timingSafeEqual(Buffer.from(stored, "hex"), Buffer.from(identifierHash, "hex"));
      },
    },
    cases: {
      async getById(caseId) {
        if (!Types.ObjectId.isValid(caseId)) return null;
        const report = await LostDeviceReport.findById(caseId).lean();
        return report ? summarizeCase(report) : null;
      },
      async findActiveForDevice(deviceId) {
        if (!Types.ObjectId.isValid(deviceId)) return null;
        const report = await LostDeviceReport.findOne({ deviceId: new Types.ObjectId(deviceId), active: true }).lean();
        return report ? summarizeCase(report) : null;
      },
      async listActiveWithNetworkSearch(limit) {
        const reports = await LostDeviceReport.find({ active: true, status: { $in: ACTIVE_CASE_STATUSES }, "networkSearch.enabled": true }).limit(limit).lean();
        return reports.map(summarizeCase);
      },
      async listForOwner(ownerId) {
        if (!Types.ObjectId.isValid(ownerId)) return [];
        const reports = await LostDeviceReport.find({ verifiedOwnerId: new Types.ObjectId(ownerId) }).sort({ createdAt: -1 }).limit(100).lean();
        return reports.map(summarizeCase);
      },
      async setNetworkSearch(caseId, enabled, reason) {
        await LostDeviceReport.updateOne({ _id: caseId }, {
          $set: enabled
            ? { "networkSearch.enabled": true, "networkSearch.enabledAt": new Date() }
            : { "networkSearch.enabled": false, "networkSearch.disabledAt": new Date(), "networkSearch.disabledReason": reason ?? "disabled" },
        });
      },
      async setLegalHold(caseId, hold) {
        const actor = Types.ObjectId.isValid(hold.actorId) ? new Types.ObjectId(hold.actorId) : undefined;
        await LostDeviceReport.updateOne({ _id: caseId }, {
          $set: hold.active
            ? { legalHold: { active: true, reason: hold.reason, setBy: actor, setAt: new Date() } }
            : { "legalHold.active": false, "legalHold.releasedBy": actor, "legalHold.releasedAt": new Date() },
          $push: { history: { action: hold.active ? "LEGAL_HOLD_SET" : "LEGAL_HOLD_RELEASED", actorId: actor, reason: hold.reason?.slice(0, 1500), occurredAt: new Date() } },
        });
      },
    },
    keys: productionKeys,
    locations: {
      encrypt: (latitude, longitude) => {
        const point = encryptCoordinates(latitude, longitude);
        return { ciphertext: point.coordinatesCiphertext, iv: point.coordinatesIv, tag: point.coordinatesTag };
      },
      decrypt: (point) => decryptCoordinates(point.ciphertext, point.iv, point.tag),
    },
    async notify(input) {
      await enqueueNotification({
        eventType: input.eventType, source: "recovery_network", recipients: [input.recipientId], title: input.title, message: input.message,
        idempotencyKey: input.idempotencyKey, severity: input.severity, notificationType: "CASE_ALERT", resourceUrl: input.resourceUrl, payload: input.payload,
      });
    },
    async audit(entry) {
      await AuditLog.create({
        userId: Types.ObjectId.isValid(entry.actorId) ? entry.actorId : undefined, action: entry.action, resource: entry.resourceType,
        resourceId: entry.resourceId, metadata: { ...(entry.metadata ?? {}), ...(Types.ObjectId.isValid(entry.actorId) ? {} : { actor: entry.actorId }) },
      });
    },
    config: defaultRecoveryNetworkConfig(),
    clock: () => new Date(),
  };
  return cached;
}
