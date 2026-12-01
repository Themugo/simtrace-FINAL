import type { DetectionSource } from "../models/deviceDetectionObservation.model.js";
import { AppError } from "../utils/AppError.js";
import { DuplicateKeyError } from "./enrollment/store.js";
import { addSeconds, newId, type RecoveryNetworkDeps } from "./recoveryNetwork/context.js";
import type { DetectionObservationDoc } from "./recoveryNetwork/types.js";
import { normaliseObservedToken, tokenIndexDigest } from "./recoveryNetwork/beaconProtocol.js";
import type { VerifiedScannerCall } from "./detectionSignature.service.js";
import { consumeScannerRate } from "./detectionScanner.service.js";
import { processObservation } from "./deviceDetectionMatching.service.js";

export interface DetectionSubmission {
  eventRef: string;
  scannerId: string;
  source: DetectionSource;
  observedIdentifierHash: string;
  identifierScheme: "rotating_beacon" | "provider_reference" | "device_key_hash";
  observedAt: Date | string | undefined;
  latitude?: number;
  longitude?: number;
  horizontalAccuracyM?: number;
  rssiDbm?: number;
  rangingDistanceM?: number;
  consentReference?: string;
}

export interface TrustedScanner {
  scannerId: string;
  enabled: boolean;
  allowedSources: readonly DetectionSource[];
  /**
   * @deprecated Ignored. Integrity is derived server-side from the signed installation request and
   * verified platform attestation (detectionSignature.service); it is never accepted from callers.
   */
  integrityVerified?: boolean;
}

export type DetectionValidation =
  | { ok: true; value: Omit<DetectionSubmission, "observedAt"> & { observedAt: Date } }
  | { ok: false; code: string; message: string };

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
const MAX_FUTURE_AGE_MS = 24 * 60 * 60 * 1000;

export function validateDetectionSubmission(
  input: DetectionSubmission,
  scanner: TrustedScanner,
  now = new Date(),
  windows: { maxAgeMs?: number; maxSkewMs?: number } = {},
): DetectionValidation {
  const maxSkew = windows.maxSkewMs ?? MAX_CLOCK_SKEW_MS;
  const maxAge = windows.maxAgeMs ?? MAX_FUTURE_AGE_MS;
  if (!scanner.enabled || scanner.scannerId !== input.scannerId) {
    return { ok: false, code: "SCANNER_NOT_AUTHORIZED", message: "The scanner is not enabled for this submission." };
  }
  if (!scanner.allowedSources.includes(input.source)) {
    return { ok: false, code: "SOURCE_NOT_AUTHORIZED", message: "This scanner is not authorised for the declared detection source." };
  }
  if (!/^[A-Za-z0-9:_-]{8,160}$/.test(input.eventRef) || !/^[A-Za-z0-9:_-]{8,160}$/.test(input.scannerId)) {
    return { ok: false, code: "INVALID_EVENT_REFERENCE", message: "A valid event and scanner reference are required." };
  }
  if (!/^[a-f0-9]{32,256}$/i.test(input.observedIdentifierHash)) {
    return { ok: false, code: "RAW_OR_INVALID_IDENTIFIER", message: "Submit a privacy-preserving identifier hash, not a raw device or subscriber identifier." };
  }
  const observedAt = new Date(input.observedAt ?? Number.NaN);
  if (!Number.isFinite(observedAt.getTime())) {
    return { ok: false, code: "INVALID_OBSERVATION_TIME", message: "The observation timestamp is invalid." };
  }
  const age = now.getTime() - observedAt.getTime();
  if (age < -maxSkew || age > maxAge) {
    return { ok: false, code: "OBSERVATION_TIME_OUT_OF_RANGE", message: "The observation is outside the permitted freshness window." };
  }
  const hasLat = input.latitude !== undefined;
  const hasLng = input.longitude !== undefined;
  if (hasLat !== hasLng) {
    return { ok: false, code: "INCOMPLETE_COORDINATES", message: "Latitude and longitude must be supplied together." };
  }
  if (hasLat && (!Number.isFinite(input.latitude) || input.latitude! < -90 || input.latitude! > 90 ||
      !Number.isFinite(input.longitude) || input.longitude! < -180 || input.longitude! > 180)) {
    return { ok: false, code: "INVALID_COORDINATES", message: "The supplied coordinates are outside valid geographic ranges." };
  }
  if (input.horizontalAccuracyM !== undefined &&
      (!Number.isFinite(input.horizontalAccuracyM) || input.horizontalAccuracyM < 0 || input.horizontalAccuracyM > 100000)) {
    return { ok: false, code: "INVALID_LOCATION_ACCURACY", message: "Location accuracy must be between 0 and 100,000 metres." };
  }
  if (input.rssiDbm !== undefined && (!Number.isFinite(input.rssiDbm) || input.rssiDbm < -150 || input.rssiDbm > 0)) {
    return { ok: false, code: "INVALID_RSSI", message: "RSSI must be between -150 and 0 dBm." };
  }
  if (input.rangingDistanceM !== undefined &&
      (!Number.isFinite(input.rangingDistanceM) || input.rangingDistanceM < 0 || input.rangingDistanceM > 10000)) {
    return { ok: false, code: "INVALID_RANGING_DISTANCE", message: "Ranging distance must be between 0 and 10,000 metres." };
  }
  return { ok: true, value: { ...input, observedAt } };
}

// ── Authenticated batch intake (recovery network) ───────────────────────────

export interface ObservationUpload {
  eventRef: string;
  token: string;
  observedAt: string;
  latitude?: number;
  longitude?: number;
  horizontalAccuracyM?: number;
  rssiDbm?: number;
  locationIsMock?: boolean;
}

export type UploadResult = { eventRef: string; status: "accepted" | "duplicate" | "rejected"; code?: string };

/**
 * Persists an authenticated scanner batch and processes each observation. The caller MUST have
 * verified the signed installation request and the active scanner (detectionSignature.service).
 * `integrityVerified` comes from that server-side verification only. Results never reveal
 * whether an observation matched a lost device.
 *
 * This function records an observation only; it never marks a device found or recovered.
 * Matching may attach it to a case as evidence; recovery is always an owner/reviewer decision
 * through the canonical recovery workflow.
 */
export async function ingestObservationBatch(
  deps: RecoveryNetworkDeps,
  verified: VerifiedScannerCall,
  uploads: ObservationUpload[],
): Promise<{ results: UploadResult[] }> {
  if (!Array.isArray(uploads) || uploads.length === 0 || uploads.length > deps.config.maxBatchSize) {
    throw new AppError(`Submit between 1 and ${deps.config.maxBatchSize} observations per batch.`, 422, "OBSERVATION_BATCH_SIZE");
  }
  if (!(await consumeScannerRate(deps, verified.scanner, uploads.length))) {
    throw new AppError("Scanner upload rate exceeded. Retry later.", 429, "SCANNER_RATE_LIMITED");
  }
  const keys = deps.keys();
  const now = deps.clock();
  const results: UploadResult[] = [];
  const accepted: string[] = [];
  for (const upload of uploads) {
    const eventRef = typeof upload?.eventRef === "string" ? upload.eventRef : "";
    const token = normaliseObservedToken(upload?.token);
    const validation = validateDetectionSubmission({
      eventRef,
      scannerId: verified.scanner._id,
      source: "ble_beacon",
      observedIdentifierHash: token ?? "",
      identifierScheme: "rotating_beacon",
      observedAt: upload?.observedAt,
      latitude: upload?.latitude,
      longitude: upload?.longitude,
      horizontalAccuracyM: upload?.horizontalAccuracyM,
      rssiDbm: upload?.rssiDbm,
    }, { scannerId: verified.scanner._id, enabled: true, allowedSources: ["ble_beacon"] }, now, {
      maxAgeMs: deps.config.maxObservationAgeSeconds * 1000,
      maxSkewMs: deps.config.maxFutureSkewSeconds * 1000,
    });
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(eventRef)) { results.push({ eventRef: eventRef.slice(0, 100), status: "rejected", code: "INVALID_EVENT_REFERENCE" }); continue; }
    if (!token) { results.push({ eventRef, status: "rejected", code: "INVALID_BEACON_TOKEN" }); continue; }
    if (!validation.ok) { results.push({ eventRef, status: "rejected", code: validation.code }); continue; }
    const value = validation.value;
    const hasLocation = value.latitude !== undefined && value.longitude !== undefined;
    const doc: DetectionObservationDoc = {
      _id: newId(),
      eventRef: `${verified.scanner._id}:${eventRef}`,
      scannerId: verified.scanner._id,
      source: "ble_beacon",
      observedIdentifierHash: tokenIndexDigest(keys.indexKey(), token),
      identifierScheme: "rotating_beacon",
      observedAt: value.observedAt,
      receivedAt: now,
      ...(value.horizontalAccuracyM !== undefined ? { horizontalAccuracyM: value.horizontalAccuracyM } : {}),
      ...(value.rssiDbm !== undefined ? { rssiDbm: value.rssiDbm } : {}),
      verification: "unmatched",
      confidence: 0,
      integrityVerified: verified.integrityVerified,
      processing: "pending",
      riskFlags: upload.locationIsMock === true ? ["client_reported_mock_location"] : [],
      ...(hasLocation ? { pendingLocation: deps.locations.encrypt(value.latitude!, value.longitude!) } : {}),
      telemetryExpiresAt: addSeconds(now, deps.config.unmatchedTelemetryTtlSeconds),
      consentReference: `${verified.scanner.consent.version}:${verified.scanner._id}`,
    };
    try {
      await deps.observations.insertOne(doc);
      accepted.push(doc._id);
      results.push({ eventRef, status: "accepted" });
    } catch (error) {
      if (error instanceof DuplicateKeyError) { results.push({ eventRef, status: "duplicate" }); continue; }
      throw error;
    }
  }
  for (const id of accepted) {
    try {
      await processObservation(deps, id);
    } catch {
      // Left "pending"; the processing job retries it. The upload itself is durably accepted.
    }
  }
  return { results };
}
