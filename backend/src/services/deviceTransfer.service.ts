import crypto from "node:crypto";
import mongoose, { Types } from "mongoose";
import { Device } from "../models/device.model.js";
import { DeviceTransfer, IDeviceTransfer } from "../models/deviceTransfer.model.js";
import { AppError } from "../utils/AppError.js";
import { revokeDeviceLocationAccess, pauseDeviceLocationSessions } from "./locationAccess.service.js";

function asObjectId(value: unknown, label: string): Types.ObjectId {
  const text = String(value ?? "");
  if (!Types.ObjectId.isValid(text)) throw AppError.badRequest(`Invalid ${label}`);
  return new Types.ObjectId(text);
}

export async function initiateDeviceTransfer(data: Record<string, unknown>): Promise<IDeviceTransfer> {
  const deviceId = asObjectId(data.deviceId, "device identifier");
  const fromUserId = asObjectId(data.fromUserId, "current owner");
  const toUserId = asObjectId(data.toUserId, "recipient account");
  const createdBy = String(data.createdBy || fromUserId.toString());
  if (!data.termsAccepted) throw AppError.badRequest("Transfer terms must be accepted");
  if (fromUserId.equals(toUserId)) throw AppError.badRequest("A device cannot be transferred to its current owner");

  const device = await Device.findOne({
    _id: deviceId,
    owner: fromUserId,
    status: "active",
    ownershipVerificationStatus: "verified",
  });
  if (!device) throw AppError.notFound("Verified active device not found");
  const existingTransfer = await DeviceTransfer.findOne({
    deviceId: deviceId.toString(),
    status: { $in: ["pending", "accepted", "confirmed", "disputed"] },
  });
  if (existingTransfer) throw new AppError("A transfer is already open for this device.", 409, "TRANSFER_ALREADY_PENDING");

  const recipient = await mongoose.connection.collection("users").findOne(
    { _id: toUserId },
    { projection: { _id: 1, status: 1, disabled: 1, isActive: 1 } },
  );
  if (!recipient || recipient.disabled === true || recipient.isActive === false ||
      ["disabled", "suspended", "deleted", "blocked"].includes(String(recipient.status || "").toLowerCase())) {
    throw AppError.badRequest("The recipient account is not eligible to receive this device");
  }

  const transferId = `transfer_${crypto.randomBytes(16).toString("hex")}`;
  const transferType = ["gift", "sale", "inheritance", "other"].includes(String(data.transferType))
    ? String(data.transferType) as "gift" | "sale" | "inheritance" | "other"
    : "other";
  const salePrice = typeof data.salePrice === "number" ? data.salePrice : undefined;
  const currency = typeof data.currency === "string" ? data.currency : undefined;
  const paymentMethod = typeof data.paymentMethod === "string" ? data.paymentMethod : undefined;
  const paymentReference = typeof data.paymentReference === "string" ? data.paymentReference : undefined;

  let transfer: IDeviceTransfer;
  try {
    transfer = await DeviceTransfer.create({
      transferId,
      deviceId: deviceId.toString(),
      fromUserId: fromUserId.toString(),
      userId: fromUserId.toString(),
      toUserId: toUserId.toString(),
      transferType,
      transferDate: data.transferDate ? new Date(String(data.transferDate)) : new Date(),
      salePrice,
      currency,
      paymentMethod,
      paymentReference,
      note: typeof data.note === "string" ? data.note.slice(0, 500) : undefined,
      termsAccepted: true,
      status: "pending",
      fromUserVerified: true,
      fromUserVerifiedAt: new Date(),
      toUserVerified: false,
      disputeRaised: false,
      disputeResolved: false,
      createdBy,
      updatedBy: createdBy,
    });
  } catch (error: any) {
    if (error?.code === 11000) throw new AppError("A transfer is already pending for this device.", 409, "TRANSFER_ALREADY_PENDING");
    throw error;
  }

  const updated = await Device.findOneAndUpdate(
    { _id: deviceId, owner: fromUserId, status: "active", ownershipVerificationStatus: "verified" },
    {
      $set: { status: "ownership_transfer_pending" },
      $push: {
        ownershipHistory: {
          action: "transfer_initiated",
          fromOwnerId: fromUserId,
          toOwnerId: toUserId,
          actorId: fromUserId,
          method: "owner_initiated_two_party_transfer",
          occurredAt: new Date(),
        },
      },
    },
    { new: true },
  );

  if (!updated) {
    await DeviceTransfer.deleteOne({ _id: transfer._id, status: "pending" });
    throw new AppError("Device ownership changed while the transfer was being created.", 409, "TRANSFER_CONFLICT");
  }
  await pauseDeviceLocationSessions(deviceId, fromUserId, "Device ownership transfer is pending.");
  return transfer;
}

export async function completeDeviceTransfer(transferId: string): Promise<IDeviceTransfer> {
  const transfer = await DeviceTransfer.findOne({ transferId });
  if (!transfer) throw AppError.notFound("Transfer not found");
  if (transfer.status === "completed") return transfer;
  if (!["accepted", "confirmed"].includes(transfer.status) || !transfer.fromUserVerified || !transfer.toUserVerified) {
    throw AppError.badRequest("Both parties must confirm before the transfer can complete");
  }

  const fromUserId = transfer.fromUserId || transfer.userId;
  if (!fromUserId) throw AppError.badRequest("Transfer is missing its original owner reference");
  const device = await Device.findOne({
    _id: transfer.deviceId,
    owner: new Types.ObjectId(fromUserId),
    status: "ownership_transfer_pending",
  });

  if (device) {
    await revokeDeviceLocationAccess(transfer.deviceId, transfer.toUserId, "Device ownership transfer is completing; previous location consents and sessions are invalidated.");
    const updatedDevice = await Device.findOneAndUpdate(
      { _id: transfer.deviceId, owner: new Types.ObjectId(fromUserId), status: "ownership_transfer_pending" },
      {
        $set: {
          owner: new Types.ObjectId(transfer.toUserId),
          status: "active",
          ownershipVerificationStatus: "verified",
          ownershipVerificationMethod: "owner_transfer_confirmed",
          ownershipVerifiedAt: new Date(),
          associationStatus: "associated",
          authorizedManagers: [],
        },
        $push: {
          ownershipHistory: {
            action: "ownership_transferred",
            fromOwnerId: new Types.ObjectId(fromUserId),
            toOwnerId: new Types.ObjectId(transfer.toUserId),
            actorId: new Types.ObjectId(transfer.toUserId),
            method: "two_party_owner_transfer",
            occurredAt: new Date(),
          },
        },
      },
      { new: true },
    );
    if (!updatedDevice) throw new AppError("Device ownership changed during transfer.", 409, "TRANSFER_CONFLICT");
  } else {
    // Idempotent recovery if the device update succeeded but transfer completion did not.
    const alreadyTransferred = await Device.exists({
      _id: transfer.deviceId,
      owner: new Types.ObjectId(transfer.toUserId),
      ownershipVerificationMethod: "owner_transfer_confirmed",
    });
    if (!alreadyTransferred) throw new AppError("Device is no longer in the expected transfer state.", 409, "TRANSFER_CONFLICT");
    await revokeDeviceLocationAccess(transfer.deviceId, transfer.toUserId, "Device ownership transfer completed; previous location consents and sessions are invalidated.");
  }

  transfer.status = "completed";
  transfer.completedAt = new Date();
  transfer.updatedBy = transfer.toUserId.toString();
  await transfer.save();
  return transfer;
}

export async function acceptDeviceTransfer(transferId: string, userId: string): Promise<IDeviceTransfer> {
  const recipientId = asObjectId(userId, "recipient account");
  const transfer = await DeviceTransfer.findOne({
    transferId,
    toUserId: recipientId.toString(),
    status: { $in: ["pending", "accepted", "confirmed"] },
  });
  if (!transfer) throw AppError.notFound("Pending transfer not found");
  if (transfer.status === "pending") {
    transfer.toUserVerified = true;
    transfer.toUserVerifiedAt = new Date();
    transfer.status = "accepted";
    transfer.updatedBy = recipientId.toString();
    await transfer.save();
  }
  // Older transfer records did not persist sender confirmation consistently.
  // Keep them accepted-but-pending until the sender confirms through the active API.
  if (!transfer.fromUserVerified) return transfer;
  return completeDeviceTransfer(transferId);
}

export async function confirmDeviceTransfer(transferId: string, userId: string): Promise<IDeviceTransfer> {
  const senderId = asObjectId(userId, "current owner");
  const transfer = await DeviceTransfer.findOne({
    transferId,
    $or: [{ fromUserId: senderId.toString() }, { userId: senderId.toString() }],
    status: { $in: ["pending", "accepted", "confirmed"] },
  });
  if (!transfer) throw AppError.notFound("Pending transfer not found");
  transfer.fromUserVerified = true;
  transfer.fromUserVerifiedAt = new Date();
  transfer.status = transfer.toUserVerified ? "accepted" : "pending";
  transfer.updatedBy = senderId.toString();
  await transfer.save();
  if (transfer.toUserVerified) return completeDeviceTransfer(transferId);
  return transfer;
}

export async function cancelDeviceTransfer(transferId: string, userId: string, reason = "cancelled"): Promise<IDeviceTransfer> {
  const actorId = asObjectId(userId, "account");
  const transfer = await DeviceTransfer.findOne({
    transferId,
    $or: [{ fromUserId: actorId.toString() }, { userId: actorId.toString() }, { toUserId: actorId.toString() }],
    status: { $in: ["pending", "accepted", "confirmed"] },
  });
  if (!transfer) throw AppError.notFound("Pending transfer not found");
  const fromUserId = transfer.fromUserId || transfer.userId;
  if (!fromUserId) throw AppError.badRequest("Transfer is missing its original owner reference");
  transfer.status = "cancelled";
  transfer.cancelledAt = new Date();
  transfer.updatedBy = actorId.toString();
  await transfer.save();
  await Device.updateOne(
    { _id: transfer.deviceId, owner: new Types.ObjectId(fromUserId), status: "ownership_transfer_pending" },
    {
      $set: { status: "active" },
      $push: {
        ownershipHistory: {
          action: "transfer_cancelled",
          fromOwnerId: new Types.ObjectId(fromUserId),
          toOwnerId: new Types.ObjectId(transfer.toUserId),
          actorId,
          method: "transfer_cancelled",
          note: reason.slice(0, 500),
          occurredAt: new Date(),
        },
      },
    },
  );
  return transfer;
}

export async function raiseDispute(transferId: string, userId: string, reason: string): Promise<IDeviceTransfer> {
  const actorId = asObjectId(userId, "account");
  const transfer = await DeviceTransfer.findOne({
    transferId,
    $or: [{ fromUserId: actorId.toString() }, { userId: actorId.toString() }, { toUserId: actorId.toString() }],
    status: { $in: ["pending", "accepted", "confirmed"] },
  });
  if (!transfer) throw AppError.notFound("Pending transfer not found");
  transfer.status = "disputed";
  transfer.disputeRaised = true;
  transfer.disputeRaisedBy = actorId.toString();
  transfer.disputeReason = reason.slice(0, 500);
  transfer.updatedBy = actorId.toString();
  await transfer.save();
  return transfer;
}

export async function resolveDispute(transferId: string, resolution: string, resolvedBy: string): Promise<IDeviceTransfer> {
  const transfer = await DeviceTransfer.findOne({ transferId, status: "disputed" });
  if (!transfer) throw AppError.notFound("Disputed transfer not found");
  const fromUserId = transfer.fromUserId || transfer.userId;
  if (!fromUserId) throw AppError.badRequest("Transfer is missing its original owner reference");
  transfer.disputeResolved = true;
  transfer.disputeResolution = resolution.slice(0, 500);
  transfer.resolution = resolution.slice(0, 500);
  transfer.status = "resolved";
  transfer.updatedBy = resolvedBy;
  await transfer.save();
  await Device.updateOne(
    { _id: transfer.deviceId, owner: new Types.ObjectId(fromUserId), status: "ownership_transfer_pending" },
    { $set: { status: "active" } },
  );
  return transfer;
}

export async function getDeviceTransfer(transferId: string) {
  const transfer = await DeviceTransfer.findOne({ transferId });
  if (!transfer) throw AppError.notFound("Transfer not found");
  return transfer;
}

export async function getDeviceTransfersByDevice(deviceId: string) {
  return DeviceTransfer.find({ deviceId: asObjectId(deviceId, "device identifier").toString() }).sort({ createdAt: -1 });
}

export async function getDeviceTransfersByUser(userId: string) {
  const id = asObjectId(userId, "account");
  return DeviceTransfer.find({ $or: [{ fromUserId: id.toString() }, { userId: id.toString() }, { toUserId: id.toString() }] }).sort({ createdAt: -1 });
}

export async function getPendingTransfers(userId: string) {
  const id = asObjectId(userId, "account");
  return DeviceTransfer.find({
    $or: [{ fromUserId: id.toString() }, { userId: id.toString() }, { toUserId: id.toString() }],
    status: { $in: ["pending", "accepted", "confirmed"] },
  }).sort({ createdAt: -1 });
}

export async function getDisputedTransfers() {
  return DeviceTransfer.find({ status: "disputed", disputeResolved: false }).sort({ createdAt: -1 });
}
