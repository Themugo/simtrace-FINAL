/**
 * The single canonical-device creation path. Used by POST /api/devices and by device
 * enrollment (consumer and enterprise) so there is exactly one registry and one set of
 * duplicate/anti-enumeration rules.
 */
import { Types } from "mongoose";
import { Device, type IDevice } from "../models/device.model.js";
import { AppError } from "../utils/AppError.js";
import { hashDeviceIdentifier, isValidDeviceIdentifier, normalizeDeviceIdentifier } from "./deviceIdentifier.service.js";

export const DEVICE_REGISTRATION_CONFLICT_MESSAGE =
  "This device identifier cannot be registered. If you believe this is an error, submit an ownership claim.";

export interface CanonicalRegistrationInput {
  imei: string;
  /** Personal owner. `null` for organisation-declared devices: organisations never become personal owners. */
  ownerId: Types.ObjectId | null;
  actorId: Types.ObjectId;
  serialNumber?: string;
  make?: string;
  model?: string;
  category?: "phone" | "tablet" | "laptop" | "wearable" | "other";
  deviceName?: string;
  deviceType?: string;
  nickname?: string;
  source: "web" | "mobile" | "admin";
  method: string;
}

export function conflictError(): AppError {
  return new AppError(DEVICE_REGISTRATION_CONFLICT_MESSAGE, 409, "DEVICE_REGISTRATION_CONFLICT");
}

export async function findDeviceByIdentifier(imei: string): Promise<IDevice | null> {
  const normalized = normalizeDeviceIdentifier(imei);
  const imeiHash = hashDeviceIdentifier(normalized);
  const legacyNormalizedPattern = new RegExp(`^${normalized.split("").join("[\\s-]*")}$`);
  return Device.findOne({ $or: [{ imeiHash }, { imei: normalized }, { imei: legacyNormalizedPattern }] }).select("+imei");
}

export async function registerCanonicalDevice(input: CanonicalRegistrationInput): Promise<IDevice> {
  const imei = normalizeDeviceIdentifier(input.imei);
  if (!isValidDeviceIdentifier(imei)) throw AppError.badRequest("Enter a valid 15–17 digit device identifier");
  const imeiHash = hashDeviceIdentifier(imei);
  if (await findDeviceByIdentifier(imei)) {
    // Same response for own and third-party records: no device/account enumeration.
    throw conflictError();
  }
  const category = input.category || (["phone", "tablet", "laptop", "wearable", "other"].includes(input.deviceType || "") ? input.deviceType as any : "phone");
  try {
    return await Device.create({
      imei,
      imeiHash,
      serialNumber: input.serialNumber,
      make: input.make,
      model: input.model,
      category,
      deviceName: input.deviceName || input.nickname || [input.make, input.model].filter(Boolean).join(" ") || "My device",
      deviceType: input.deviceType || input.category,
      nickname: input.nickname,
      owner: input.ownerId,
      status: "pending_verification",
      ownershipVerificationStatus: "not_submitted",
      registrationSource: input.source,
      associationStatus: input.ownerId ? "associated" : "unassigned",
      ownershipHistory: [{
        action: "registered",
        toOwnerId: input.ownerId ?? undefined,
        actorId: input.actorId,
        method: input.method,
        occurredAt: new Date(),
      }],
    });
  } catch (error: any) {
    if (error?.code === 11000) throw conflictError();
    throw error;
  }
}
