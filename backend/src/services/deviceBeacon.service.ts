/**
 * Workstream B — beacon credentials: issuance, key versioning, rotation, expiry, revocation,
 * and the resolution index that maps rotating tokens back to devices with an ACTIVE recovery case.
 */
import { AppError } from "../utils/AppError.js";
import { DuplicateKeyError } from "./enrollment/store.js";
import { b64url } from "./enrollment/crypto.js";
import type { InstallationDoc } from "./enrollment/types.js";
import {
  BEACON_ALGORITHM, SIMTRACE_BEACON_SERVICE_UUID, beaconToken, epochBounds, epochOf, generateBeaconSecret, tokenIndexDigest,
} from "./recoveryNetwork/beaconProtocol.js";
import { addSeconds, newId, type NetworkActor, type RecoveryCaseSummary, type RecoveryNetworkDeps } from "./recoveryNetwork/context.js";
import type { BeaconCredentialDoc, BeaconTokenIndexDoc } from "./recoveryNetwork/types.js";
import { assertRecoveryEligibility, getActiveProfile } from "./recoveryProfile.service.js";

const aad = (credential: Pick<BeaconCredentialDoc, "_id" | "deviceId" | "keyVersion">) =>
  `${BEACON_ALGORITHM}:${credential._id}:${credential.deviceId}:${credential.keyVersion}`;

export function serializeCredential(credential: BeaconCredentialDoc) {
  return {
    credentialId: credential._id,
    keyVersion: credential.keyVersion,
    algorithm: credential.algorithm,
    serviceUuid: SIMTRACE_BEACON_SERVICE_UUID,
    rotationPeriodSeconds: credential.rotationPeriodSeconds,
    status: credential.status,
    issuedAt: credential.issuedAt,
    expiresAt: credential.expiresAt,
  };
}

/**
 * Issues a new beacon credential to the device's bound installation. The caller must have
 * verified a signed installation request; the secret is returned exactly once and stored only
 * wrapped. Any previous active credential is superseded (short grace for in-flight uploads).
 */
export async function provisionBeaconCredential(deps: RecoveryNetworkDeps, actor: NetworkActor, installation: InstallationDoc, deviceId: string) {
  assertRecoveryEligibility(await deps.devices.getById(deviceId), actor.userId);
  const profile = await getActiveProfile(deps, deviceId);
  if (!profile || profile.ownerId !== actor.userId) {
    throw new AppError("Enable recovery protection for this device before provisioning a beacon.", 409, "RECOVERY_PROTECTION_REQUIRED");
  }
  if (profile.installationId !== installation._id) {
    throw new AppError("Only the installation bound to this device can hold its beacon credential.", 403, "RECOVERY_INSTALLATION_NOT_BOUND");
  }
  const keys = deps.keys();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const now = deps.clock();
    const latest = await deps.credentials.findOne({ deviceId }, { sort: { keyVersion: -1 } });
    await deps.credentials.updateMany({ deviceId, status: "active" }, {
      $set: { status: "superseded", supersededAt: now, graceUntil: addSeconds(now, deps.config.credentialGraceSeconds), updatedAt: now },
    });
    const secret = generateBeaconSecret();
    const base = { _id: newId(), deviceId, keyVersion: (latest?.keyVersion ?? 0) + 1 };
    const credential: BeaconCredentialDoc = {
      ...base,
      ownerId: actor.userId,
      installationId: installation._id,
      algorithm: BEACON_ALGORITHM,
      rotationPeriodSeconds: deps.config.rotationPeriodSeconds,
      wrappedSecret: keys.wrap(secret, aad(base)),
      status: "active",
      issuedAt: now,
      expiresAt: addSeconds(now, deps.config.credentialLifetimeDays * 86400),
      createdAt: now,
      updatedAt: now,
    };
    try {
      await deps.credentials.insertOne(credential);
    } catch (error) {
      if (error instanceof DuplicateKeyError) continue; // concurrent provisioning: re-read the latest version
      throw error;
    }
    const activeCase = await deps.cases.findActiveForDevice(deviceId);
    if (activeCase?.networkSearchEnabled) await generateTokenIndexForCase(deps, activeCase);
    await deps.audit({ actorId: actor.userId, action: "recovery.beacon_provisioned", resourceType: "device", resourceId: deviceId, metadata: { credentialId: credential._id, keyVersion: credential.keyVersion, installationId: installation._id } });
    return { credential: serializeCredential(credential), secret: b64url(secret) };
  }
  throw new AppError("Beacon provisioning is busy. Retry.", 503, "RECOVERY_BEACON_CONTENTION");
}

/** Revokes every non-terminal credential for a device and removes its resolution index. */
export async function revokeDeviceCredentials(deps: RecoveryNetworkDeps, deviceId: string, reason: string): Promise<number> {
  const now = deps.clock();
  const revoked = await deps.credentials.updateMany({ deviceId, status: { $in: ["active", "superseded"] } }, {
    $set: { status: "revoked", revokedAt: now, revocationReason: reason.slice(0, 120), updatedAt: now },
  });
  await deps.tokenIndex.deleteMany({ deviceId });
  return revoked;
}

/** Expires credentials past their lifetime and superseded credentials past their grace window. */
export async function expireCredentials(deps: RecoveryNetworkDeps): Promise<number> {
  const now = deps.clock();
  const expiredActive = await deps.credentials.updateMany({ status: "active", expiresAt: { $lte: now } }, { $set: { status: "expired", updatedAt: now } });
  const expiredGrace = await deps.credentials.updateMany({ status: "superseded", graceUntil: { $lte: now } }, { $set: { status: "expired", updatedAt: now } });
  return expiredActive + expiredGrace;
}

/**
 * Ensures the resolution index covers the case's search window for every usable credential of
 * the device. Idempotent. Only devices with an ACTIVE case and network search are ever indexed,
 * and never for epochs before the case was activated.
 */
export async function generateTokenIndexForCase(deps: RecoveryNetworkDeps, recoveryCase: RecoveryCaseSummary): Promise<number> {
  if (!recoveryCase.active || !recoveryCase.networkSearchEnabled) return 0;
  const profile = await getActiveProfile(deps, recoveryCase.deviceId);
  if (!profile || profile.ownerId !== recoveryCase.ownerId) return 0;
  const now = deps.clock();
  const keys = deps.keys();
  const indexKey = keys.indexKey();
  const credentials = await deps.credentials.find({
    deviceId: recoveryCase.deviceId,
    $or: [{ status: "active", expiresAt: { $gt: now } }, { status: "superseded", graceUntil: { $gt: now } }],
  }, { select: "+wrappedSecret" });
  let inserted = 0;
  for (const credential of credentials) {
    const period = credential.rotationPeriodSeconds;
    const windowStart = Math.max(recoveryCase.activatedAt.getTime(), now.getTime() - deps.config.tokenIndexLookbackSeconds * 1000, credential.issuedAt.getTime());
    const windowEnd = Math.min(
      now.getTime() + deps.config.tokenIndexLookaheadSeconds * 1000,
      credential.status === "superseded" && credential.graceUntil ? credential.graceUntil.getTime() : credential.expiresAt.getTime(),
    );
    if (windowEnd < windowStart) continue;
    const secret = keys.unwrap(credential.wrappedSecret, aad(credential));
    try {
      for (let epoch = epochOf(windowStart, period); epoch <= epochOf(windowEnd, period); epoch += 1) {
        const token = beaconToken(secret, credential.keyVersion, epoch);
        const row: BeaconTokenIndexDoc = {
          _id: tokenIndexDigest(indexKey, token),
          credentialId: credential._id,
          deviceId: credential.deviceId,
          caseId: recoveryCase.id,
          epoch,
          // Keep each row resolvable for the maximum accepted upload delay after its epoch ends.
          expiresAt: addSeconds(epochBounds(epoch, period).end, deps.config.maxObservationAgeSeconds),
        };
        try {
          await deps.tokenIndex.insertOne(row);
          inserted += 1;
        } catch (error) {
          if (!(error instanceof DuplicateKeyError)) throw error;
        }
      }
    } finally {
      secret.fill(0);
    }
  }
  return inserted;
}

export type TokenResolution =
  | { status: "unresolved" }
  | { status: "epoch_mismatch"; row: BeaconTokenIndexDoc }
  | { status: "resolved"; row: BeaconTokenIndexDoc; credential: BeaconCredentialDoc };

/**
 * Resolves an observed token digest. A token is only valid for its own epoch (±1 for clock skew),
 * which defeats replay of a captured token outside its rotation window.
 */
export async function resolveTokenDigest(deps: RecoveryNetworkDeps, digest: string, observedAt: Date): Promise<TokenResolution> {
  const row = await deps.tokenIndex.findOne({ _id: digest });
  if (!row) return { status: "unresolved" };
  const credential = await deps.credentials.findOne({ _id: row.credentialId });
  if (!credential || credential.status === "revoked") return { status: "unresolved" };
  if (Math.abs(row.epoch - epochOf(observedAt, credential.rotationPeriodSeconds)) > 1) return { status: "epoch_mismatch", row };
  const observedMs = observedAt.getTime();
  if (observedMs > credential.expiresAt.getTime()) return { status: "unresolved" };
  if (credential.status === "superseded" && (!credential.graceUntil || observedMs > credential.graceUntil.getTime())) return { status: "unresolved" };
  if (credential.status === "expired" && observedMs > (credential.graceUntil ?? credential.expiresAt).getTime()) return { status: "unresolved" };
  return { status: "resolved", row, credential };
}

export async function currentCredentialStatus(deps: RecoveryNetworkDeps, actor: NetworkActor, installation: InstallationDoc, deviceId: string) {
  const profile = await getActiveProfile(deps, deviceId);
  if (!profile || profile.ownerId !== actor.userId || profile.installationId !== installation._id) throw AppError.notFound("Beacon credential not found");
  const credential = await deps.credentials.findOne({ deviceId, status: "active" });
  return credential ? serializeCredential(credential) : null;
}
