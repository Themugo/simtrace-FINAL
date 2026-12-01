/** Production wiring: Mongoose-backed collections and adapters to existing SIMTRACE systems. */
import { Types } from "mongoose";
import { Device } from "../../models/device.model.js";
import { AuditLog } from "../../models/auditLog.model.js";
import { DeviceIdentifierObservation } from "../../models/deviceIdentifierObservation.model.js";
import { InstitutionalMember, InstitutionalPartner } from "../../models/institutional.model.js";
import {
  DeviceAttestation, DeviceCapability, DeviceEnrollment, DeviceEnrollmentChallenge, DeviceEnrollmentEvent, DeviceInstallation, DevicePermissionHistory,
  DeviceRiskEvent, EnterpriseDeviceAssignment, EnterpriseEnrollmentPolicy, EnterpriseManagementEvidence, InstallationRequestNonce,
} from "../../models/deviceEnrollment.model.js";
import { registerCanonicalDevice } from "../deviceRegistration.service.js";
import { enqueueNotification } from "../notification.service.js";
import { loadEnrollmentConfig, type CanonicalDevicePort, type CanonicalDeviceSummary, type EnrollmentDeps, type OrganizationDirectory } from "./context.js";
import { MongooseCollection } from "./store.js";
import { GooglePlayIntegrityVerifier } from "./attestation/playIntegrity.js";
import { AppleAppAttestVerifier } from "./attestation/appAttest.js";

function summarize(device: any): CanonicalDeviceSummary {
  return {
    id: String(device._id), ownerId: device.owner ? String(device.owner) : null, status: device.status, make: device.make, model: device.model,
    deviceName: device.deviceName, ownershipVerificationStatus: device.ownershipVerificationStatus,
  };
}

export const mongoCanonicalDevices: CanonicalDevicePort = {
  async findByIdentifierHash(imeiHash) {
    const device = await Device.findOne({ imeiHash }).select("owner status make model deviceName ownershipVerificationStatus").lean();
    return device ? summarize(device) : null;
  },
  async getById(id) {
    if (!Types.ObjectId.isValid(id)) return null;
    const device = await Device.findById(id).select("owner status make model deviceName ownershipVerificationStatus").lean();
    return device ? summarize(device) : null;
  },
  async register(input) {
    const device = await registerCanonicalDevice({
      imei: input.imei, ownerId: input.ownerId ? new Types.ObjectId(input.ownerId) : null, actorId: new Types.ObjectId(input.actorId),
      make: input.make, model: input.model, deviceName: input.deviceName, source: input.source, method: input.method,
    });
    return summarize(device.toObject());
  },
};

export const institutionalDirectory: OrganizationDirectory = {
  async getOrganization(organizationId) {
    if (!Types.ObjectId.isValid(organizationId)) return null;
    const partner: any = await InstitutionalPartner.findById(organizationId).select("legalName displayName verificationStatus verificationExpiresAt status").lean();
    if (!partner) return null;
    const notExpired = !partner.verificationExpiresAt || new Date(partner.verificationExpiresAt) > new Date();
    return { id: String(partner._id), name: partner.displayName || partner.legalName, verified: partner.verificationStatus === "verified" && notExpired, active: partner.status === "active" };
  },
  async getMembership(organizationId, userId) {
    if (!Types.ObjectId.isValid(organizationId)) return null;
    const member: any = await InstitutionalMember.findOne({ partnerId: new Types.ObjectId(organizationId), userId }).select("role status permissions").lean();
    return member ? { role: member.role, status: member.status, permissions: member.permissions ?? [] } : null;
  },
  async listMemberships(userId) {
    const members: any[] = await InstitutionalMember.find({ userId, status: "active" }).select("partnerId role status permissions").limit(50).lean();
    return members.map((member) => ({ organizationId: String(member.partnerId), role: member.role, status: member.status, permissions: member.permissions ?? [] }));
  },
};

let cached: EnrollmentDeps | undefined;

export function productionEnrollmentDeps(): EnrollmentDeps {
  if (cached) return cached;
  const config = loadEnrollmentConfig();
  cached = {
    installations: new MongooseCollection(DeviceInstallation),
    challenges: new MongooseCollection(DeviceEnrollmentChallenge),
    nonces: new MongooseCollection(InstallationRequestNonce),
    enrollments: new MongooseCollection(DeviceEnrollment),
    events: new MongooseCollection(DeviceEnrollmentEvent),
    attestations: new MongooseCollection(DeviceAttestation),
    capabilities: new MongooseCollection(DeviceCapability),
    permissionHistory: new MongooseCollection(DevicePermissionHistory),
    riskEvents: new MongooseCollection(DeviceRiskEvent),
    assignments: new MongooseCollection(EnterpriseDeviceAssignment),
    managementEvidence: new MongooseCollection(EnterpriseManagementEvidence),
    policies: new MongooseCollection(EnterpriseEnrollmentPolicy),
    identifierObservations: new MongooseCollection(DeviceIdentifierObservation as any),
    devices: mongoCanonicalDevices,
    organizations: institutionalDirectory,
    audit: {
      async write(entry) {
        const record = await AuditLog.create({
          userId: entry.actorId, action: entry.action, resource: "device_enrollment", resourceId: entry.resourceId,
          ipAddress: entry.ipAddress, deviceInfo: entry.userAgent?.slice(0, 300), metadata: entry.metadata,
        });
        return String(record._id);
      },
    },
    notifications: {
      async notify(input) {
        await enqueueNotification({
          eventType: input.type, source: "device_enrollment", recipients: [input.userId], title: input.title, message: input.body,
          payload: input.data, severity: "warning", notificationType: "SECURITY_ALERT", resourceUrl: "/devices/security",
        });
      },
    },
    playIntegrity: new GooglePlayIntegrityVerifier(config.playIntegrity),
    appAttest: new AppleAppAttestVerifier(config.appAttest),
    config,
    clock: () => new Date(),
  };
  return cached;
}

