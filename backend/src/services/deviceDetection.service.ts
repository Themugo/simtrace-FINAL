import { DeviceDetectionObservation, DetectionSource } from "../models/deviceDetectionObservation.model.js";

export interface DetectionSubmission {
  eventRef: string;
  scannerId: string;
  source: DetectionSource;
  observedIdentifierHash: string;
  identifierScheme: "rotating_beacon" | "provider_reference" | "device_key_hash";
  observedAt: Date | string;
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
  integrityVerified: boolean;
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
): DetectionValidation {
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
  const observedAt = new Date(input.observedAt);
  if (!Number.isFinite(observedAt.getTime())) {
    return { ok: false, code: "INVALID_OBSERVATION_TIME", message: "The observation timestamp is invalid." };
  }
  const age = now.getTime() - observedAt.getTime();
  if (age < -MAX_CLOCK_SKEW_MS || age > MAX_FUTURE_AGE_MS) {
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

/**
 * Persistence is intentionally separated from scanner authentication and device matching.
 * Callers must supply a scanner principal established by a trusted authentication layer.
 * This function records an observation only; it never marks a device found or recovered.
 */
export async function recordDetectionObservation(
  input: DetectionSubmission,
  scanner: TrustedScanner,
) {
  const validation = validateDetectionSubmission(input, scanner);
  if (!validation.ok) {
    const error = new Error(validation.message) as Error & { code?: string };
    error.code = validation.code;
    throw error;
  }
  const value = validation.value;
  try {
    return await DeviceDetectionObservation.create({
      ...value,
      integrityVerified: scanner.integrityVerified,
      verification: "unmatched",
      confidence: 0,
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      return DeviceDetectionObservation.findOne({ eventRef: value.eventRef, scannerId: value.scannerId });
    }
    throw error;
  }
}
