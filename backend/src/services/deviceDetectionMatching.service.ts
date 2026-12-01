/**
 * Workstream C — observation matching.
 *
 *   token digest ─► beacon token index (ACTIVE cases only) ─► credential ─► device
 *                ─► active LostDeviceReport with network search ─► protected recovery profile
 *                ─► risk controls ─► durable RecoverySighting ─► owner notification
 *
 * An observation that does not resolve to an active, consented recovery case is UNMATCHED: it
 * never becomes a sighting, its observer position is discarded immediately, and the telemetry
 * expires. The scanner is never told whether an observation matched.
 */
import type { RecoveryNetworkDeps } from "./recoveryNetwork/context.js";
import type { DetectionObservationDoc } from "./recoveryNetwork/types.js";
import { resolveTokenDigest } from "./deviceBeacon.service.js";
import { getActiveProfile } from "./recoveryProfile.service.js";
import { recordScannerOutcome } from "./detectionScanner.service.js";
import { assessObservation } from "./deviceDetectionRisk.service.js";
import { attachObservation, notifyOwnerOfSighting } from "./recoverySighting.service.js";
import { addSeconds } from "./recoveryNetwork/context.js";

export interface ProcessingContext {
  locationIsMock?: boolean;
}

export type ProcessingOutcome = { processing: "matched"; sightingId: string } | { processing: "unmatched" | "rejected"; reason: string };

async function finish(deps: RecoveryNetworkDeps, observation: DetectionObservationDoc, processing: "unmatched" | "rejected", reason: string, flags: string[] = []): Promise<ProcessingOutcome> {
  const now = deps.clock();
  await deps.observations.findOneAndUpdate({ _id: observation._id, processing: "pending" }, {
    $set: {
      processing, processingReason: reason, verification: processing === "rejected" ? "rejected" : "unmatched", riskFlags: flags,
      telemetryExpiresAt: addSeconds(now, deps.config.unmatchedTelemetryTtlSeconds),
    },
    $unset: { pendingLocation: true },
  });
  return { processing, reason };
}

export async function processObservation(deps: RecoveryNetworkDeps, observationId: string, context: ProcessingContext = {}): Promise<ProcessingOutcome> {
  const observation = await deps.observations.findOne({ _id: observationId, processing: "pending" }, { select: "+pendingLocation +observedIdentifierHash" });
  if (!observation) return { processing: "unmatched", reason: "already_processed" };

  const resolution = await resolveTokenDigest(deps, observation.observedIdentifierHash, observation.observedAt);
  if (resolution.status === "unresolved") return finish(deps, observation, "unmatched", "token_unresolved");

  const scanner = await deps.scanners.findOne({ _id: observation.scannerId });
  if (!scanner) return finish(deps, observation, "rejected", "scanner_missing");
  if (resolution.status === "epoch_mismatch") {
    await recordScannerOutcome(deps, scanner._id, "rejected");
    return finish(deps, observation, "rejected", "token_epoch_mismatch", ["possible_token_replay"]);
  }

  const recoveryCase = await deps.cases.getById(resolution.row.caseId);
  if (!recoveryCase || !recoveryCase.active || !recoveryCase.networkSearchEnabled || recoveryCase.deviceId !== resolution.credential.deviceId) {
    return finish(deps, observation, "unmatched", "case_not_active");
  }
  if (observation.observedAt.getTime() < recoveryCase.activatedAt.getTime()) return finish(deps, observation, "unmatched", "observed_before_case");
  const profile = await getActiveProfile(deps, recoveryCase.deviceId);
  if (!profile || profile.ownerId !== recoveryCase.ownerId) return finish(deps, observation, "unmatched", "profile_not_protected");

  const location = observation.pendingLocation ? deps.locations.decrypt(observation.pendingLocation) : undefined;
  const risk = assessObservation(deps.config, {
    observedAt: observation.observedAt,
    receivedAt: observation.receivedAt,
    rssiDbm: observation.rssiDbm,
    accuracyM: observation.horizontalAccuracyM,
    location,
    locationIsMock: context.locationIsMock ?? observation.riskFlags.includes("client_reported_mock_location"),
    integrityVerified: observation.integrityVerified,
    scanner,
    caseOwnerId: recoveryCase.ownerId,
  });
  if (risk.reject) {
    if (risk.reject !== "self_detection") await recordScannerOutcome(deps, scanner._id, "rejected");
    return finish(deps, observation, "rejected", risk.reject, risk.flags);
  }

  const { sighting } = await attachObservation(deps, {
    recoveryCase,
    observedAt: observation.observedAt,
    scanner,
    integrityVerified: observation.integrityVerified,
    location: risk.usableLocation,
    cell: risk.cell,
    rssiDbm: observation.rssiDbm,
    weight: risk.weight,
    flags: risk.flags,
  });
  // Case-linked: the observation becomes part of the case evidence and leaves the telemetry TTL.
  await deps.observations.findOneAndUpdate({ _id: observation._id, processing: "pending" }, {
    $set: {
      processing: "matched", processingReason: "matched_active_case", verification: sighting.state === "corroborated" ? "corroborated" : "candidate",
      confidence: risk.weight, riskFlags: risk.flags, matchedDeviceId: recoveryCase.deviceId, recoveryCaseId: recoveryCase.id,
      credentialId: resolution.credential._id, sightingId: sighting._id,
    },
    $unset: { pendingLocation: true, telemetryExpiresAt: true },
  });
  await recordScannerOutcome(deps, scanner._id, "accepted", risk.cell ? { at: observation.observedAt, cell: risk.cell } : undefined);
  await notifyOwnerOfSighting(deps, sighting, profile.notificationPreference);
  return { processing: "matched", sightingId: sighting._id };
}

/** Crash recovery: re-processes observations left pending (e.g. process restart mid-batch). */
export async function processPendingObservations(deps: RecoveryNetworkDeps, olderThanSeconds = 30, limit = 200): Promise<number> {
  const cutoff = addSeconds(deps.clock(), -olderThanSeconds);
  const pending = await deps.observations.find({ processing: "pending", receivedAt: { $lte: cutoff } }, { limit, sort: { receivedAt: 1 } });
  let processed = 0;
  for (const observation of pending) {
    await processObservation(deps, observation._id);
    processed += 1;
  }
  return processed;
}
