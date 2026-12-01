import mongoose, { Types } from "mongoose";
import { Device, IDevice } from "../models/device.model.js";
import { DeviceDispute } from "../models/deviceDispute.model.js";
import { AppError } from "../utils/AppError.js";

export type DevicePermission = "view" | "manage_profile" | "manage_delegation" | "transfer" | "view_history" | "submit_evidence" | "manage_dispute";

export async function assertDevicePermission(device: IDevice, userId: Types.ObjectId, permission: DevicePermission): Promise<void> {
  if (["removed", "revoked"].includes(device.status)) throw AppError.notFound("Device not found");
  const isOwner = device.owner?.toString() === userId.toString();
  const activeDispute = device.securityHold === true || Boolean(await DeviceDispute.exists({ deviceId: device._id, active: true }));
  if (activeDispute && ["manage_delegation", "transfer"].includes(permission)) {
    throw new AppError("This device is on a security hold while an ownership or access dispute is reviewed.", 423, "DEVICE_SECURITY_HOLD");
  }

  if (isOwner) {
    if (["manage_delegation", "transfer"].includes(permission) && device.ownershipVerificationStatus !== "verified") {
      throw AppError.forbidden("Verified device ownership is required for this operation.");
    }
    return;
  }

  if (permission === "submit_evidence" && await DeviceDispute.exists({ deviceId: device._id, reporterId: userId, active: true })) return;
  if (!["view", "manage_profile", "view_history"].includes(permission)) throw AppError.forbidden();
  const manager = (device.authorizedManagers || []).find((grant: any) =>
    grant.userId?.toString() === userId.toString() && !grant.revokedAt &&
    (!grant.expiresAt || new Date(grant.expiresAt).getTime() > Date.now()) &&
    grant.scopes?.includes(permission === "view" || permission === "view_history" ? "view" : "manage"),
  ) as any;
  if (!manager) throw AppError.notFound("Device not found");
  if (manager.relationship === "organization") {
    if (!manager.organizationId) throw AppError.forbidden();
    const membership = await mongoose.connection.collection("organizationmembers").findOne({
      organization: new mongoose.Types.ObjectId(String(manager.organizationId)), user: userId, status: "active",
    }, { projection: { _id: 1 } });
    if (!membership) throw AppError.forbidden("Active organization membership is required.");
  }
}

export async function requireVerifiedOwner(deviceId: string, userId: Types.ObjectId, permission: DevicePermission): Promise<IDevice> {
  if (!Types.ObjectId.isValid(deviceId)) throw AppError.notFound("Device not found");
  const device = await Device.findById(deviceId);
  if (!device) throw AppError.notFound("Device not found");
  await assertDevicePermission(device, userId, permission);
  if (device.owner?.toString() !== userId.toString()) throw AppError.forbidden("Only the current verified owner can perform this operation.");
  return device;
}
