/**
 * Workstream A — canonical recovery profiles.
 *
 * A recovery profile records that the VERIFIED OWNER of a canonical device has explicitly
 * consented to the device being findable through the SIMTRACE recovery network, and binds the
 * device's own SIMTRACE installation (the beacon advertiser). Device identity, ownership and
 * status stay on the canonical `devices` record; the profile never duplicates them.
 */
import { AppError } from "../utils/AppError.js";
import { DuplicateKeyError } from "./enrollment/store.js";
import { protectedIdentifierHash, validateTypedIdentifier, type TypedIdentifierType } from "./deviceIdentifier.service.js";
import { newId, type NetworkActor, type RecoveryDeviceSummary, type RecoveryNetworkDeps } from "./recoveryNetwork/context.js";
import type { RecoveryProfileDoc } from "./recoveryNetwork/types.js";
import { revokeDeviceCredentials } from "./deviceBeacon.service.js";

const INELIGIBLE_DEVICE_STATES = new Set(["removed", "revoked", "transferred", "blacklisted", "ownership_transfer_pending"]);

/** Ownership and state rules shared by every recovery-network entry point. */
export function assertRecoveryEligibility(device: RecoveryDeviceSummary | null, ownerId: string): RecoveryDeviceSummary {
  if (!device) throw AppError.notFound("Device not found");
  if (device.ownerId !== ownerId) throw AppError.notFound("Device not found"); // never reveal another account's device
  if (device.ownershipVerificationStatus !== "verified") {
    throw new AppError("Verified ownership is required before recovery protection can be enabled.", 403, "RECOVERY_OWNERSHIP_UNVERIFIED");
  }
  if (INELIGIBLE_DEVICE_STATES.has(device.status)) {
    throw new AppError("This device is not eligible for recovery protection in its current state.", 409, "RECOVERY_DEVICE_INELIGIBLE");
  }
  return device;
}

export interface EnableProtectionInput {
  deviceId: string;
  consent: true;
  consentVersion: string;
  installationId: string;
  identifier?: { type: TypedIdentifierType; value: string };
  notificationPreference?: RecoveryProfileDoc["notificationPreference"];
}

export async function enableRecoveryProtection(deps: RecoveryNetworkDeps, actor: NetworkActor, input: EnableProtectionInput): Promise<RecoveryProfileDoc> {
  if (input.consent !== true || input.consentVersion !== deps.config.consentVersion) {
    throw new AppError("Review and accept the current recovery-network consent before enabling protection.", 409, "RECOVERY_CONSENT_VERSION_MISMATCH", { consentVersion: deps.config.consentVersion });
  }
  const device = assertRecoveryEligibility(await deps.devices.getById(input.deviceId), actor.userId);

  // Installation binding: the advertiser must be this owner's active installation, linked to this device.
  const installation = await deps.enrollment().installations.findOne({ _id: input.installationId });
  if (!installation || installation.userId !== actor.userId) throw new AppError("The installation could not be bound to this device.", 422, "RECOVERY_INSTALLATION_NOT_BINDABLE");
  if (installation.status !== "active") throw new AppError("The installation is not active. Re-enroll the device.", 409, "RECOVERY_INSTALLATION_INACTIVE");
  if (installation.deviceId !== device.id) {
    throw new AppError("This installation is not linked to the device. Complete device enrollment on the device itself first.", 422, "RECOVERY_INSTALLATION_NOT_LINKED");
  }

  let method: RecoveryProfileDoc["ownerVerification"]["method"] = "verified_ownership";
  if (input.identifier) {
    const validation = validateTypedIdentifier(input.identifier.type, input.identifier.value);
    if (!validation.valid) throw new AppError("The identifier is not valid for its type.", 422, "RECOVERY_IDENTIFIER_INVALID", { reason: validation.reason });
    if (input.identifier.type !== "imei1" && input.identifier.type !== "imei2") {
      throw new AppError("Only IMEI confirmation is supported for owner verification.", 422, "RECOVERY_IDENTIFIER_TYPE_UNSUPPORTED");
    }
    const matched = await deps.devices.identifierHashMatches(device.id, protectedIdentifierHash(validation.type, validation.normalized));
    if (!matched) {
      await deps.audit({ actorId: actor.userId, action: "recovery.profile_identifier_mismatch", resourceType: "device", resourceId: device.id });
      throw new AppError("The identifier does not match this device.", 422, "RECOVERY_IDENTIFIER_MISMATCH");
    }
    method = "verified_ownership_and_identifier";
  }

  const now = deps.clock();
  const existing = await deps.profiles.findOne({ deviceId: device.id });
  const fields = {
    ownerId: actor.userId,
    status: "protected" as const,
    installationId: installation._id,
    crowdFindable: { consentVersion: input.consentVersion, givenAt: now },
    ownerVerification: { method, verifiedAt: now, ...(input.identifier ? { identifierType: input.identifier.type } : {}) },
    notificationPreference: input.notificationPreference ?? existing?.notificationPreference ?? "all_sightings",
    updatedAt: now,
  };
  let profile: RecoveryProfileDoc | null;
  try {
    if (existing) {
      // A new owner, or a different advertiser installation, invalidates every earlier beacon credential.
      if (existing.installationId !== installation._id || existing.ownerId !== actor.userId) {
        await revokeDeviceCredentials(deps, device.id, existing.ownerId !== actor.userId ? "owner_changed" : "installation_rebound");
      }
      profile = await deps.profiles.findOneAndUpdate({ _id: existing._id }, { $set: fields });
    } else {
      profile = await deps.profiles.insertOne({ _id: newId(), deviceId: device.id, createdAt: now, ...fields });
    }
  } catch (error) {
    if (error instanceof DuplicateKeyError) {
      throw new AppError("This installation already protects another device. Withdraw that protection first.", 409, "RECOVERY_INSTALLATION_ALREADY_BOUND");
    }
    throw error;
  }
  await deps.audit({ actorId: actor.userId, action: "recovery.protection_enabled", resourceType: "device", resourceId: device.id, metadata: { installationId: installation._id, method, consentVersion: input.consentVersion } });
  return profile!;
}

/** Revocable participation: withdrawing consent stops beacon resolution immediately. */
export async function withdrawRecoveryProtection(deps: RecoveryNetworkDeps, actor: NetworkActor, deviceId: string, reason = "owner_withdrew_consent"): Promise<RecoveryProfileDoc> {
  const profile = await deps.profiles.findOne({ deviceId, ownerId: actor.userId });
  if (!profile) throw AppError.notFound("Recovery protection not found");
  const now = deps.clock();
  const updated = await deps.profiles.findOneAndUpdate({ _id: profile._id }, { $set: { status: "consent_withdrawn", "crowdFindable.withdrawnAt": now, updatedAt: now } });
  await revokeDeviceCredentials(deps, deviceId, reason);
  const activeCase = await deps.cases.findActiveForDevice(deviceId);
  if (activeCase?.networkSearchEnabled) await deps.cases.setNetworkSearch(activeCase.id, false, "owner_withdrew_consent");
  await deps.audit({ actorId: actor.userId, action: "recovery.protection_withdrawn", resourceType: "device", resourceId: deviceId, metadata: { reason } });
  return updated!;
}

/** Loads a protected profile that still belongs to the device's current verified owner. */
export async function getActiveProfile(deps: RecoveryNetworkDeps, deviceId: string): Promise<RecoveryProfileDoc | null> {
  const profile = await deps.profiles.findOne({ deviceId, status: "protected" });
  if (!profile) return null;
  const device = await deps.devices.getById(deviceId);
  if (!device || device.ownerId !== profile.ownerId || device.ownershipVerificationStatus !== "verified") return null;
  return profile;
}

export function serializeProfile(profile: RecoveryProfileDoc | null) {
  if (!profile) return null;
  return {
    status: profile.status,
    installationBound: Boolean(profile.installationId),
    consentVersion: profile.crowdFindable.consentVersion,
    consentGivenAt: profile.crowdFindable.givenAt,
    consentWithdrawnAt: profile.crowdFindable.withdrawnAt ?? null,
    ownerVerification: profile.ownerVerification.method,
    notificationPreference: profile.notificationPreference,
    updatedAt: profile.updatedAt,
  };
}

/** Owner overview: every owned device with its protection, beacon and case state. */
export async function recoveryOverview(deps: RecoveryNetworkDeps, actor: NetworkActor) {
  const devices = await deps.devices.listOwned(actor.userId);
  const cases = await deps.cases.listForOwner(actor.userId);
  return Promise.all(devices.map(async (device) => {
    const profile = await deps.profiles.findOne({ deviceId: device.id, ownerId: actor.userId });
    const credential = await deps.credentials.findOne({ deviceId: device.id, status: "active" });
    const activeCase = cases.find((c) => c.deviceId === device.id && c.active) ?? null;
    return {
      device: { id: device.id, make: device.make, model: device.model, name: device.deviceName, status: device.status, ownershipVerified: device.ownershipVerificationStatus === "verified" },
      protection: serializeProfile(profile),
      beacon: credential ? { keyVersion: credential.keyVersion, issuedAt: credential.issuedAt, expiresAt: credential.expiresAt, rotationPeriodSeconds: credential.rotationPeriodSeconds } : null,
      activeCase: activeCase ? { id: activeCase.id, caseReference: activeCase.caseReference, status: activeCase.status, networkSearchEnabled: activeCase.networkSearchEnabled, legalHold: activeCase.legalHold } : null,
    };
  }));
}
