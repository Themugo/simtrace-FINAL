/**
 * Workstream C — false-positive and abuse controls for matched observations.
 *
 * The observer's position is evidence that the beacon was NEAR a participating phone, not proof
 * of where the device is. These rules decide whether an observation may contribute to a
 * recovery sighting, whether its position is usable, and how much weight it carries. A single
 * observation can never exceed SINGLE_OBSERVATION_CEILING; higher confidence requires
 * corroboration by distinct participants.
 */
import { distanceMetres, geohash, geohashCentre } from "./recoveryNetwork/geo.js";
import type { RecoveryNetworkConfig } from "./recoveryNetwork/context.js";
import type { ScannerDoc } from "./recoveryNetwork/types.js";

export const SINGLE_OBSERVATION_CEILING = 0.7;
/** Half-diagonal of a geohash-7 cell (~153 m x 153 m), used as travel tolerance. */
const CELL_TOLERANCE_M = 110;

export interface RiskInput {
  observedAt: Date;
  receivedAt: Date;
  rssiDbm?: number;
  accuracyM?: number;
  location?: { latitude: number; longitude: number };
  locationIsMock?: boolean;
  integrityVerified: boolean;
  scanner: ScannerDoc;
  caseOwnerId: string;
}

export interface RiskAssessment {
  reject: string | null;
  flags: string[];
  usableLocation: { latitude: number; longitude: number; accuracyM: number } | null;
  cell: string | null;
  weight: number;
}

export function assessObservation(config: RecoveryNetworkConfig, input: RiskInput): RiskAssessment {
  const flags: string[] = [];
  // The owner's own phone detecting their device is not independent crowd evidence.
  if (input.scanner.userId === input.caseOwnerId) {
    return { reject: "self_detection", flags: ["self_detection"], usableLocation: null, cell: null, weight: 0 };
  }

  let usableLocation: RiskAssessment["usableLocation"] = null;
  if (input.location) {
    if (input.locationIsMock) flags.push("mock_location_reported");
    else if (input.accuracyM === undefined) flags.push("location_accuracy_missing");
    else if (input.accuracyM > config.maxUsableAccuracyM) flags.push("location_accuracy_insufficient");
    else usableLocation = { ...input.location, accuracyM: input.accuracyM };
  } else {
    flags.push("no_observer_location");
  }
  const cell = usableLocation ? geohash(usableLocation.latitude, usableLocation.longitude, 7) : null;

  // Impossible travel between the scanner's consecutive positions suggests location spoofing.
  const last = input.scanner.lastObservation;
  if (cell && last?.cell && last.at) {
    const seconds = Math.abs(input.observedAt.getTime() - new Date(last.at).getTime()) / 1000;
    const metres = Math.max(0, distanceMetres(geohashCentre(last.cell), geohashCentre(cell)) - 2 * CELL_TOLERANCE_M);
    if (metres > 0 && (seconds < 1 || metres / seconds > config.maxPlausibleSpeedMps)) {
      return { reject: "impossible_travel", flags: [...flags, "impossible_travel"], usableLocation: null, cell: null, weight: 0 };
    }
  }

  const delaySeconds = (input.receivedAt.getTime() - input.observedAt.getTime()) / 1000;
  if (delaySeconds > 6 * 3600) flags.push("delayed_upload");
  if (input.rssiDbm !== undefined && input.rssiDbm < -95) flags.push("weak_signal");
  if (!input.integrityVerified) flags.push("scanner_unattested");
  if (input.scanner.reputation.score < 0.3) flags.push("low_scanner_reputation");

  let weight = 0.3;
  if (input.integrityVerified) weight += 0.15;
  if (usableLocation && usableLocation.accuracyM <= 100) weight += 0.1;
  if (input.rssiDbm !== undefined && input.rssiDbm >= -80) weight += 0.05;
  weight += 0.15 * input.scanner.reputation.score;
  if (flags.includes("delayed_upload")) weight -= 0.1;
  if (flags.includes("weak_signal")) weight -= 0.05;
  weight = Math.min(SINGLE_OBSERVATION_CEILING, Math.max(0.05, Number(weight.toFixed(3))));
  return { reject: null, flags, usableLocation, cell, weight };
}
