/**
 * Workstream B — scanner identity: explicit opt-in registration bound to an enrollment
 * installation key, expiry/renewal, participant withdrawal, administrative suspension and
 * revocation, reputation and rate limiting. A scanner's identity is never disclosed to owners.
 */
import { AppError } from "../utils/AppError.js";
import { DuplicateKeyError } from "./enrollment/store.js";
import { assertInstallationUnrestricted } from "./enrollment/installations.js";
import type { InstallationDoc } from "./enrollment/types.js";
import { addSeconds, isAdmin, newId, type NetworkActor, type RecoveryNetworkDeps } from "./recoveryNetwork/context.js";
import type { ScannerDoc } from "./recoveryNetwork/types.js";

export function serializeScanner(scanner: ScannerDoc) {
  return {
    scannerId: scanner._id,
    installationId: scanner.installationId,
    platform: scanner.platform,
    status: scanner.status,
    consent: { version: scanner.consent.version, givenAt: scanner.consent.givenAt, backgroundScanning: scanner.consent.backgroundScanning, withdrawnAt: scanner.consent.withdrawnAt ?? null },
    capability: scanner.capability,
    registeredAt: scanner.registeredAt,
    expiresAt: scanner.expiresAt,
    suspended: scanner.status === "suspended" ? { reason: scanner.suspension?.reason, at: scanner.suspension?.at } : null,
  };
}

export async function registerScanner(deps: RecoveryNetworkDeps, actor: NetworkActor, installation: InstallationDoc, input: {
  consent: true; consentVersion: string; backgroundScanning: boolean; backgroundCapability: ScannerDoc["capability"]["backgroundScan"];
}): Promise<{ scanner: ScannerDoc; created: boolean }> {
  if (input.consent !== true || input.consentVersion !== deps.config.consentVersion) {
    throw new AppError("Review and accept the current scanning consent before participating.", 409, "RECOVERY_CONSENT_VERSION_MISMATCH", { consentVersion: deps.config.consentVersion });
  }
  assertInstallationUnrestricted(installation);
  if (installation.platform === "web") throw new AppError("Web installations cannot scan for Bluetooth beacons.", 422, "SCANNER_PLATFORM_UNSUPPORTED");
  const now = deps.clock();
  const live = await deps.scanners.findOne({ installationId: installation._id, status: { $in: ["active", "suspended"] } });
  if (live) {
    if (live.userId !== actor.userId) throw new AppError("Scanner registration could not be completed.", 409, "SCANNER_REGISTRATION_CONFLICT");
    if (live.status === "suspended") throw new AppError("Scanning participation for this installation is suspended pending review.", 423, "SCANNER_SUSPENDED");
    const refreshed = await deps.scanners.findOneAndUpdate({ _id: live._id }, {
      $set: { consent: { version: input.consentVersion, givenAt: now, backgroundScanning: input.backgroundScanning }, capability: { backgroundScan: input.backgroundCapability }, updatedAt: now },
    });
    return { scanner: refreshed!, created: false };
  }
  const scanner: ScannerDoc = {
    _id: newId(),
    userId: actor.userId,
    installationId: installation._id,
    platform: installation.platform,
    status: "active",
    consent: { version: input.consentVersion, givenAt: now, backgroundScanning: input.backgroundScanning },
    capability: { backgroundScan: input.backgroundCapability },
    registeredAt: now,
    expiresAt: addSeconds(now, deps.config.scannerLifetimeDays * 86400),
    reputation: { accepted: 0, rejected: 0, score: 0.5 },
    rate: { windowStart: now, count: 0 },
    createdAt: now,
    updatedAt: now,
  };
  try {
    await deps.scanners.insertOne(scanner);
  } catch (error) {
    if (error instanceof DuplicateKeyError) throw new AppError("Scanner registration is already in progress for this installation.", 409, "SCANNER_REGISTRATION_CONFLICT");
    throw error;
  }
  await deps.audit({ actorId: actor.userId, action: "recovery.scanner_registered", resourceType: "detection_scanner", resourceId: scanner._id, metadata: { installationId: installation._id, backgroundScanning: input.backgroundScanning, consentVersion: input.consentVersion } });
  return { scanner, created: true };
}

/** Loads a scanner that may submit right now through this installation. */
export async function requireActiveScanner(deps: RecoveryNetworkDeps, scannerId: string, installation: InstallationDoc): Promise<ScannerDoc> {
  const scanner = await deps.scanners.findOne({ _id: scannerId });
  // Identical response for unknown and foreign scanners.
  if (!scanner || scanner.installationId !== installation._id || scanner.userId !== installation.userId) {
    throw new AppError("Scanner credential could not be verified.", 401, "SCANNER_NOT_AUTHORIZED");
  }
  const now = deps.clock();
  if (scanner.status === "active" && scanner.expiresAt.getTime() <= now.getTime()) {
    await deps.scanners.findOneAndUpdate({ _id: scanner._id, status: "active" }, { $set: { status: "expired", updatedAt: now } });
    throw new AppError("Scanner participation has expired. Renew participation in the app.", 401, "SCANNER_EXPIRED");
  }
  if (scanner.status === "suspended") throw new AppError("Scanning participation is suspended pending review.", 423, "SCANNER_SUSPENDED");
  if (scanner.status !== "active" || scanner.consent.withdrawnAt) throw new AppError("Scanning participation has ended.", 401, "SCANNER_REVOKED");
  return scanner;
}

export async function renewScanner(deps: RecoveryNetworkDeps, actor: NetworkActor, installation: InstallationDoc, scannerId: string, consentVersion: string) {
  if (consentVersion !== deps.config.consentVersion) {
    throw new AppError("Review and accept the current scanning consent to renew.", 409, "RECOVERY_CONSENT_VERSION_MISMATCH", { consentVersion: deps.config.consentVersion });
  }
  const scanner = await deps.scanners.findOne({ _id: scannerId, userId: actor.userId, installationId: installation._id, status: { $in: ["active", "expired"] } });
  if (!scanner) throw AppError.notFound("Scanner not found");
  const now = deps.clock();
  const renewed = await deps.scanners.findOneAndUpdate({ _id: scanner._id, status: { $in: ["active", "expired"] } }, {
    $set: { status: "active", expiresAt: addSeconds(now, deps.config.scannerLifetimeDays * 86400), renewedAt: now, "consent.version": consentVersion, "consent.givenAt": now, updatedAt: now },
  });
  await deps.audit({ actorId: actor.userId, action: "recovery.scanner_renewed", resourceType: "detection_scanner", resourceId: scanner._id });
  return renewed!;
}

/**
 * Participant withdrawal. Works without the installation (e.g. lost phone). Unmatched telemetry
 * from this scanner is scheduled for immediate deletion; case evidence already attached to a
 * recovery case is retained under the case's retention and legal-hold rules.
 */
export async function withdrawScanner(deps: RecoveryNetworkDeps, actor: NetworkActor, scannerId: string) {
  const scanner = await deps.scanners.findOne({ _id: scannerId, userId: actor.userId });
  if (!scanner) throw AppError.notFound("Scanner not found");
  const now = deps.clock();
  const updated = await deps.scanners.findOneAndUpdate({ _id: scanner._id }, {
    $set: { status: "revoked", "consent.withdrawnAt": now, revocation: { reason: "participant_withdrew", by: actor.userId, at: now }, updatedAt: now },
  });
  const purged = await deps.observations.updateMany({ scannerId: scanner._id, processing: { $in: ["pending", "unmatched", "rejected"] } }, {
    $set: { telemetryExpiresAt: now }, $unset: { pendingLocation: true },
  });
  await deps.audit({ actorId: actor.userId, action: "recovery.scanner_withdrawn", resourceType: "detection_scanner", resourceId: scanner._id, metadata: { telemetryScheduledForDeletion: purged } });
  return updated!;
}

export async function listMyScanners(deps: RecoveryNetworkDeps, actor: NetworkActor) {
  const scanners = await deps.scanners.find({ userId: actor.userId }, { sort: { registeredAt: -1 }, limit: 20 });
  return scanners.map(serializeScanner);
}

export async function adminSetScannerStatus(deps: RecoveryNetworkDeps, actor: NetworkActor, scannerId: string, action: "suspend" | "reinstate" | "revoke", reason: string) {
  if (!isAdmin(actor)) throw AppError.forbidden("Platform administrator access is required.");
  const now = deps.clock();
  const transitions = {
    suspend: { from: ["active"], set: { status: "suspended", suspension: { reason, by: actor.userId, at: now } } },
    reinstate: { from: ["suspended"], set: { status: "active" } },
    revoke: { from: ["active", "suspended", "expired"], set: { status: "revoked", revocation: { reason, by: actor.userId, at: now } } },
  } as const;
  const transition = transitions[action];
  const updated = await deps.scanners.findOneAndUpdate({ _id: scannerId, status: { $in: [...transition.from] } }, { $set: { ...transition.set, updatedAt: now } });
  if (!updated) throw new AppError("The scanner is not in a state that allows this action.", 409, "SCANNER_INVALID_TRANSITION");
  await deps.audit({ actorId: actor.userId, action: `recovery.scanner_${action}`, resourceType: "detection_scanner", resourceId: scannerId, metadata: { reason } });
  return serializeScanner(updated);
}

/** Atomic sliding-hour rate limit. Returns false when the batch would exceed the limit. */
export async function consumeScannerRate(deps: RecoveryNetworkDeps, scanner: ScannerDoc, count: number): Promise<boolean> {
  const now = deps.clock();
  const windowFloor = addSeconds(now, -3600);
  const limit = deps.config.scannerHourlyLimit;
  if (count > limit) return false;
  const within = await deps.scanners.findOneAndUpdate(
    { _id: scanner._id, "rate.windowStart": { $gt: windowFloor }, "rate.count": { $lte: limit - count } },
    { $inc: { "rate.count": count }, $set: { updatedAt: now } },
  );
  if (within) return true;
  const reset = await deps.scanners.findOneAndUpdate(
    { _id: scanner._id, "rate.windowStart": { $lte: windowFloor } },
    { $set: { "rate.windowStart": now, "rate.count": count, updatedAt: now } },
  );
  return Boolean(reset);
}

/** Laplace-smoothed acceptance ratio. Low reputation lowers sighting confidence and can trigger review. */
export async function recordScannerOutcome(deps: RecoveryNetworkDeps, scannerId: string, outcome: "accepted" | "rejected", lastObservation?: { at: Date; cell?: string }) {
  const scanner = await deps.scanners.findOne({ _id: scannerId });
  if (!scanner) return;
  const accepted = scanner.reputation.accepted + (outcome === "accepted" ? 1 : 0);
  const rejected = scanner.reputation.rejected + (outcome === "rejected" ? 1 : 0);
  await deps.scanners.findOneAndUpdate({ _id: scannerId }, {
    $set: {
      reputation: { accepted, rejected, score: (accepted + 1) / (accepted + rejected + 2) },
      ...(lastObservation ? { lastObservation } : {}),
      updatedAt: deps.clock(),
    },
  });
}

export async function expireScanners(deps: RecoveryNetworkDeps): Promise<number> {
  const now = deps.clock();
  return deps.scanners.updateMany({ status: "active", expiresAt: { $lte: now } }, { $set: { status: "expired", updatedAt: now } });
}
