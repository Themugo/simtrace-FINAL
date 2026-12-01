/**
 * Workstream C/D — durable, case-linked recovery sightings (evidence), corroboration, owner
 * notification, legal holds and retention.
 *
 * Privacy rules enforced here:
 *  - Owners never receive scanner identities, counts of named participants, or the precise
 *    observer position: owner views snap the position to a ~150 m cell centre and widen the
 *    stated uncertainty. Assigned reviewers see the precise position under audit.
 *  - Sightings have no TTL. They are deleted only by the retention job, after the case is closed
 *    and its retention period has elapsed, and never while the case or sighting is on legal hold.
 */
import crypto from "node:crypto";
import { AppError } from "../utils/AppError.js";
import { DuplicateKeyError } from "./enrollment/store.js";
import { bleRangeEstimateMetres, distanceMetres, geohashCentre } from "./recoveryNetwork/geo.js";
import { addSeconds, isAdmin, newId, type NetworkActor, type RecoveryCaseSummary, type RecoveryNetworkDeps } from "./recoveryNetwork/context.js";
import type { RecoverySightingDoc, ScannerDoc } from "./recoveryNetwork/types.js";
import { SINGLE_OBSERVATION_CEILING } from "./deviceDetectionRisk.service.js";

const CELL_DISPLAY_UNCERTAINTY_M = 110;

export function scannerParticipantDigest(deps: RecoveryNetworkDeps, scanner: ScannerDoc): string {
  // Distinct PEOPLE corroborate, not distinct installations of the same account.
  return crypto.createHmac("sha256", deps.keys().scannerDigestKey()).update(`participant:${scanner.userId}`).digest("hex");
}

export interface AttachInput {
  recoveryCase: RecoveryCaseSummary;
  observedAt: Date;
  scanner: ScannerDoc;
  integrityVerified: boolean;
  location: { latitude: number; longitude: number; accuracyM: number } | null;
  cell: string | null;
  rssiDbm?: number;
  weight: number;
  flags: string[];
}

function bucketOf(at: Date, seconds: number): Date {
  return new Date(Math.floor(at.getTime() / (seconds * 1000)) * seconds * 1000);
}

/** Adds an accepted observation to its case sighting (creating it if needed). Returns the sighting and whether its state advanced. */
export async function attachObservation(deps: RecoveryNetworkDeps, input: AttachInput): Promise<{ sighting: RecoverySightingDoc; created: boolean; corroboratedNow: boolean }> {
  const bucketStart = bucketOf(input.observedAt, deps.config.sightingBucketSeconds);
  const cell = input.cell ?? "none";
  const digest = scannerParticipantDigest(deps, input.scanner);
  const uncertainty = input.location ? Math.round(input.location.accuracyM + bleRangeEstimateMetres(input.rssiDbm)) : undefined;
  const encrypted = input.location ? deps.locations.encrypt(input.location.latitude, input.location.longitude) : undefined;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const now = deps.clock();
    const existing = await deps.sightings.findOne({ caseId: input.recoveryCase.id, bucketStart, cell }, { select: "+scannerDigests +location" });
    if (!existing) {
      const sighting: RecoverySightingDoc = {
        _id: newId(),
        caseId: input.recoveryCase.id,
        caseReference: input.recoveryCase.caseReference,
        deviceId: input.recoveryCase.deviceId,
        ownerId: input.recoveryCase.ownerId,
        source: "crowd_ble",
        bucketStart,
        cell,
        firstObservedAt: input.observedAt,
        lastObservedAt: input.observedAt,
        observationCount: 1,
        distinctScannerCount: 1,
        scannerDigests: [digest],
        attestedObservationCount: input.integrityVerified ? 1 : 0,
        ...(encrypted ? { location: encrypted, accuracyM: uncertainty } : {}),
        locationBasis: input.location ? "observer_position_near_beacon" : "no_observer_position",
        confidence: input.weight,
        state: "candidate",
        riskFlags: [...new Set(input.flags)],
        notifiedStates: [],
        legalHold: { active: input.recoveryCase.legalHold, ...(input.recoveryCase.legalHold ? { reason: "case_legal_hold", setAt: now } : {}) },
        retention: {},
        createdAt: now,
        updatedAt: now,
      };
      try {
        await deps.sightings.insertOne(sighting);
      } catch (error) {
        if (error instanceof DuplicateKeyError) continue; // a concurrent observation created it; merge instead
        throw error;
      }
      const corroboratedNow = await applyCorroboration(deps, sighting);
      return { sighting: (await deps.sightings.findOne({ _id: sighting._id }))!, created: true, corroboratedNow };
    }
    const isNewParticipant = !existing.scannerDigests.includes(digest);
    const betterLocation = encrypted && uncertainty !== undefined && (existing.accuracyM === undefined || uncertainty < existing.accuracyM);
    const set: Record<string, unknown> = {
      lastObservedAt: input.observedAt > existing.lastObservedAt ? input.observedAt : existing.lastObservedAt,
      firstObservedAt: input.observedAt < existing.firstObservedAt ? input.observedAt : existing.firstObservedAt,
      observationCount: existing.observationCount + 1,
      attestedObservationCount: existing.attestedObservationCount + (input.integrityVerified ? 1 : 0),
      confidence: Math.max(existing.confidence, input.weight),
      riskFlags: [...new Set([...existing.riskFlags, ...input.flags])],
      updatedAt: now,
    };
    if (isNewParticipant) {
      set.scannerDigests = [...existing.scannerDigests, digest];
      set.distinctScannerCount = existing.distinctScannerCount + 1;
    }
    if (betterLocation) {
      set.location = encrypted;
      set.accuracyM = uncertainty;
      set.locationBasis = "observer_position_near_beacon";
    }
    // Optimistic concurrency on updatedAt + observationCount.
    const updated = await deps.sightings.findOneAndUpdate({ _id: existing._id, observationCount: existing.observationCount, updatedAt: existing.updatedAt }, { $set: set });
    if (!updated) continue;
    const corroboratedNow = await applyCorroboration(deps, updated);
    return { sighting: (await deps.sightings.findOne({ _id: updated._id }))!, created: false, corroboratedNow };
  }
  throw new AppError("Sighting update contention. The observation will be retried.", 503, "RECOVERY_SIGHTING_CONTENTION");
}

/**
 * Corroboration: at least N distinct participants detected the beacon in the same time bucket
 * within the corroboration radius (adjacent cells count). Returns true when this call promoted
 * the sighting to corroborated.
 */
async function applyCorroboration(deps: RecoveryNetworkDeps, sighting: RecoverySightingDoc): Promise<boolean> {
  if (sighting.state !== "candidate") return false;
  let participants = new Set(sighting.scannerDigests);
  if (sighting.cell !== "none") {
    const centre = geohashCentre(sighting.cell);
    const neighbours = await deps.sightings.find({ caseId: sighting.caseId, bucketStart: sighting.bucketStart, _id: { $ne: sighting._id } }, { select: "+scannerDigests" });
    for (const other of neighbours) {
      if (other.cell === "none" || other.state === "rejected" || other.state === "withdrawn") continue;
      if (distanceMetres(centre, geohashCentre(other.cell)) <= 500) participants = new Set([...participants, ...other.scannerDigests]);
    }
  }
  if (participants.size < deps.config.corroborationMinDistinctScanners) return false;
  const confidence = Math.min(0.95, Math.max(sighting.confidence, SINGLE_OBSERVATION_CEILING) + 0.1 * (participants.size - 1));
  const promoted = await deps.sightings.findOneAndUpdate({ _id: sighting._id, state: "candidate" }, { $set: { state: "corroborated", confidence: Number(confidence.toFixed(3)), updatedAt: deps.clock() } });
  return Boolean(promoted);
}

/**
 * Owner notification through the durable outbox. Corroborated sightings always notify (once);
 * candidate sightings notify when the owner opted into all sightings, at most once per throttle
 * window per case. Messages never identify the participant.
 */
export async function notifyOwnerOfSighting(deps: RecoveryNetworkDeps, sighting: RecoverySightingDoc, preference: "all_sightings" | "corroborated_only"): Promise<boolean> {
  const state = sighting.state;
  if (state !== "candidate" && state !== "corroborated") return false;
  if (sighting.notifiedStates.includes(state)) return false;
  if (state === "candidate") {
    if (preference !== "all_sightings") return false;
    const recent = await deps.sightings.findOne({
      caseId: sighting.caseId, notifiedStates: "candidate", updatedAt: { $gt: addSeconds(deps.clock(), -deps.config.candidateNotifyThrottleSeconds) }, _id: { $ne: sighting._id },
    });
    if (recent) return false;
  }
  const claimed = await deps.sightings.findOneAndUpdate({ _id: sighting._id, notifiedStates: { $nin: [state] } }, { $push: { notifiedStates: state }, $set: { updatedAt: deps.clock() } });
  if (!claimed) return false; // another worker already notified this state (idempotent)
  const accuracy = sighting.accuracyM !== undefined ? ` Approximate area: within about ${Math.max(sighting.accuracyM, CELL_DISPLAY_UNCERTAINTY_M)} m.` : " No position was available for this detection.";
  await deps.notify({
    recipientId: sighting.ownerId,
    eventType: state === "corroborated" ? "recovery.sighting_corroborated" : "recovery.sighting_candidate",
    title: state === "corroborated" ? "Your device was detected by several participating phones" : "Possible detection of your device",
    message: `${state === "corroborated" ? "Independent participating phones" : "A participating phone"} detected your device's SIMTRACE beacon (case ${sighting.caseReference}).${accuracy} This is the participant's approximate position, not a confirmed device location. Do not try to recover the device yourself — share the case with the police.`,
    idempotencyKey: `recovery-sighting:${sighting._id}:${state}`,
    severity: state === "corroborated" ? "error" : "warning",
    resourceUrl: `/personal/recovery?case=${sighting.caseId}`,
    payload: { caseId: sighting.caseId, sightingId: sighting._id, state },
  });
  return true;
}

function ownerView(sighting: RecoverySightingDoc) {
  // Owner view: cell centre only (protects the participant's exact position).
  const area = sighting.cell !== "none" ? geohashCentre(sighting.cell) : null;
  return {
    id: sighting._id,
    source: sighting.source,
    sourceLabel: "Detected by a participating SIMTRACE phone (Bluetooth)",
    state: sighting.state,
    confidence: sighting.confidence,
    firstObservedAt: sighting.firstObservedAt,
    lastObservedAt: sighting.lastObservedAt,
    detections: sighting.observationCount,
    corroborated: sighting.state === "corroborated",
    locationBasis: sighting.locationBasis,
    approximateArea: area ? {
      latitude: Number(area.latitude.toFixed(4)),
      longitude: Number(area.longitude.toFixed(4)),
      uncertaintyM: Math.max(sighting.accuracyM ?? 0, 0) + CELL_DISPLAY_UNCERTAINTY_M,
      label: "Approximate area near a participating phone — not a confirmed device location",
    } : null,
    legalHold: sighting.legalHold.active,
  };
}

function reviewerView(deps: RecoveryNetworkDeps, sighting: RecoverySightingDoc) {
  const point = sighting.location ? deps.locations.decrypt(sighting.location) : null;
  return {
    ...ownerView(sighting),
    observerPosition: point ? { ...point, uncertaintyM: sighting.accuracyM, label: "Observer position near beacon (not proven device position)" } : null,
    distinctParticipants: sighting.distinctScannerCount,
    attestedDetections: sighting.attestedObservationCount,
    riskFlags: sighting.riskFlags,
    retention: sighting.retention,
  };
}

async function loadCaseForOwner(deps: RecoveryNetworkDeps, actor: NetworkActor, caseId: string) {
  const recoveryCase = await deps.cases.getById(caseId);
  if (!recoveryCase || recoveryCase.ownerId !== actor.userId) throw AppError.notFound("Recovery case not found");
  const device = await deps.devices.getById(recoveryCase.deviceId);
  if (!device || device.ownerId !== actor.userId || device.ownershipVerificationStatus !== "verified") {
    throw AppError.forbidden("Current verified ownership is required to view recovery sightings.");
  }
  return recoveryCase;
}

export async function listOwnerSightings(deps: RecoveryNetworkDeps, actor: NetworkActor, caseId: string) {
  const recoveryCase = await loadCaseForOwner(deps, actor, caseId);
  const sightings = await deps.sightings.find({ caseId: recoveryCase.id, state: { $in: ["candidate", "corroborated"] } }, { sort: { lastObservedAt: -1 }, limit: 200 });
  await deps.audit({ actorId: actor.userId, action: "recovery.sightings_viewed_by_owner", resourceType: "lost_device_report", resourceId: recoveryCase.id, metadata: { count: sightings.length } });
  return {
    case: { id: recoveryCase.id, caseReference: recoveryCase.caseReference, status: recoveryCase.status, active: recoveryCase.active, networkSearchEnabled: recoveryCase.networkSearchEnabled, legalHold: recoveryCase.legalHold },
    sightings: sightings.map((s) => ownerView(s)),
    notice: "Sightings show where participating phones were when they detected your device's beacon. They are approximate and are not proof of the device's location. Detection depends on participants nearby, Bluetooth and operating-system limits, and is never guaranteed.",
  };
}

/** Reviewers: platform administrators, or the law-enforcement reviewer assigned to the case. */
export async function listReviewerSightings(deps: RecoveryNetworkDeps, actor: NetworkActor, caseId: string) {
  const recoveryCase = await deps.cases.getById(caseId);
  if (!recoveryCase) throw AppError.notFound("Recovery case not found");
  const assigned = actor.role === "law_enforcement" && recoveryCase.assignedReviewerId === actor.userId;
  if (!isAdmin(actor) && !assigned) throw AppError.forbidden("An administrator or the assigned reviewer is required.");
  const sightings = await deps.sightings.find({ caseId }, { sort: { lastObservedAt: -1 }, limit: 500, select: "+location" });
  await deps.audit({ actorId: actor.userId, action: "recovery.sightings_viewed_by_reviewer", resourceType: "lost_device_report", resourceId: caseId, metadata: { count: sightings.length, role: actor.role } });
  return { caseId, caseReference: recoveryCase.caseReference, legalHold: recoveryCase.legalHold, sightings: sightings.map((s) => reviewerView(deps, s)) };
}

export async function setCaseLegalHold(deps: RecoveryNetworkDeps, actor: NetworkActor, caseId: string, active: boolean, reason: string) {
  if (!isAdmin(actor)) throw AppError.forbidden("Platform administrator access is required to change legal holds.");
  const recoveryCase = await deps.cases.getById(caseId);
  if (!recoveryCase) throw AppError.notFound("Recovery case not found");
  await deps.cases.setLegalHold(caseId, { active, reason, actorId: actor.userId });
  const now = deps.clock();
  const affected = await deps.sightings.updateMany({ caseId }, {
    $set: active
      ? { legalHold: { active: true, reason, setBy: actor.userId, setAt: now }, updatedAt: now }
      : { "legalHold.active": false, "legalHold.releasedAt": now, updatedAt: now },
  });
  await deps.audit({ actorId: actor.userId, action: active ? "recovery.legal_hold_set" : "recovery.legal_hold_released", resourceType: "lost_device_report", resourceId: caseId, metadata: { reason, sightings: affected } });
  return { caseId, legalHold: active, sightingsAffected: affected };
}

/** Case closed/withdrawn/recovered: stop resolution, start the evidence retention clock. */
export async function onRecoveryCaseClosed(deps: RecoveryNetworkDeps, caseId: string, closedAt: Date): Promise<void> {
  await deps.tokenIndex.deleteMany({ caseId });
  await deps.cases.setNetworkSearch(caseId, false, "case_closed");
  await deps.sightings.updateMany({ caseId }, {
    $set: { "retention.caseClosedAt": closedAt, "retention.retainUntil": addSeconds(closedAt, deps.config.sightingRetentionDaysAfterClose * 86400), updatedAt: deps.clock() },
  });
}

/**
 * Retention: deletes sightings (and their matched observations) whose case has closed, whose
 * retention period has elapsed and which are not on legal hold. Active cases never qualify
 * (retainUntil is only set at closure); a case-level hold blocks deletion even if a sighting
 * record was not updated.
 */
export async function purgeExpiredEvidence(deps: RecoveryNetworkDeps, limit = 500): Promise<{ sightings: number; observations: number; heldSkipped: number }> {
  const now = deps.clock();
  const due = await deps.sightings.find({ "retention.retainUntil": { $lte: now }, "legalHold.active": { $ne: true } }, { limit });
  let sightings = 0;
  let observations = 0;
  let heldSkipped = 0;
  for (const sighting of due) {
    const recoveryCase = await deps.cases.getById(sighting.caseId);
    if (recoveryCase && (recoveryCase.legalHold || recoveryCase.active)) { heldSkipped += 1; continue; }
    observations += await deps.observations.deleteMany({ sightingId: sighting._id });
    sightings += await deps.sightings.deleteMany({ _id: sighting._id, "legalHold.active": { $ne: true } });
  }
  if (sightings) await deps.audit({ actorId: "system:recovery_retention", action: "recovery.evidence_purged", resourceType: "recovery_sighting", resourceId: "batch", metadata: { sightings, observations } });
  return { sightings, observations, heldSkipped };
}
