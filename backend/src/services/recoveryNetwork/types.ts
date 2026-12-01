/** Persistence document types for the recovery network (mirrors the Mongoose models). */
import type { WrappedSecret } from "./keyProvider.js";

export type RecoveryProfileStatus = "protected" | "consent_withdrawn" | "retired";

export interface RecoveryProfileDoc {
  _id: string;
  deviceId: string;
  ownerId: string;
  status: RecoveryProfileStatus;
  /** The device's own SIMTRACE installation that advertises the beacon (bound, owner's, linked to this device). */
  installationId?: string;
  crowdFindable: { consentVersion: string; givenAt: Date; withdrawnAt?: Date };
  ownerVerification: { method: "verified_ownership" | "verified_ownership_and_identifier"; verifiedAt: Date; identifierType?: string };
  notificationPreference: "all_sightings" | "corroborated_only";
  createdAt: Date;
  updatedAt: Date;
}

export type ScannerStatus = "active" | "suspended" | "revoked" | "expired";

export interface ScannerDoc {
  _id: string;                 // scannerId (server-issued UUID)
  userId: string;
  installationId: string;
  platform: "android" | "ios" | "web";
  status: ScannerStatus;
  consent: { version: string; givenAt: Date; backgroundScanning: boolean; withdrawnAt?: Date };
  capability: { backgroundScan: "supported" | "restricted_by_platform" | "unsupported" | "unknown" };
  registeredAt: Date;
  expiresAt: Date;
  renewedAt?: Date;
  suspension?: { reason: string; by: string; at: Date };
  revocation?: { reason: string; by: string; at: Date };
  reputation: { accepted: number; rejected: number; score: number };
  rate: { windowStart: Date; count: number };
  lastObservation?: { at: Date; cell?: string };
  createdAt: Date;
  updatedAt: Date;
}

export type BeaconCredentialStatus = "active" | "superseded" | "revoked" | "expired";

export interface BeaconCredentialDoc {
  _id: string;                 // credentialId
  deviceId: string;
  ownerId: string;
  installationId: string;
  keyVersion: number;
  algorithm: "SIMTRACE-BEACON-V1";
  rotationPeriodSeconds: number;
  wrappedSecret: WrappedSecret;
  status: BeaconCredentialStatus;
  issuedAt: Date;
  expiresAt: Date;
  /** Superseded credentials keep resolving until this instant (in-flight offline uploads). */
  graceUntil?: Date;
  supersededAt?: Date;
  revokedAt?: Date;
  revocationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BeaconTokenIndexDoc {
  _id: string;                 // HMAC(indexKey, tokenHex)
  credentialId: string;
  deviceId: string;
  caseId: string;
  epoch: number;
  expiresAt: Date;             // TTL
}

export type ObservationProcessing = "pending" | "matched" | "unmatched" | "rejected";

export interface DetectionObservationDoc {
  _id: string;
  eventRef: string;            // `${scannerId}:${clientEventRef}` (unique)
  scannerId: string;
  source: "ble_beacon";
  observedIdentifierHash: string; // HMAC token-index digest (never the raw token)
  identifierScheme: "rotating_beacon";
  observedAt: Date;
  receivedAt: Date;
  horizontalAccuracyM?: number;
  rssiDbm?: number;
  verification: "unmatched" | "candidate" | "corroborated" | "rejected" | "expired";
  confidence: number;
  /** Server-derived: signed installation request + verified platform attestation. Never caller-supplied. */
  integrityVerified: boolean;
  processing: ObservationProcessing;
  processingReason?: string;
  riskFlags: string[];
  matchedDeviceId?: string;
  recoveryCaseId?: string;
  credentialId?: string;
  sightingId?: string;
  /** Encrypted observer position, held only while processing; cleared once handed to a sighting or discarded. */
  pendingLocation?: { ciphertext: string; iv: string; tag: string };
  /** TTL anchor. Absent for observations attached to case evidence (never auto-deleted). */
  telemetryExpiresAt?: Date;
  consentReference: string;
}

export type SightingState = "candidate" | "corroborated" | "rejected" | "withdrawn";

export interface RecoverySightingDoc {
  _id: string;
  caseId: string;
  caseReference: string;
  deviceId: string;
  ownerId: string;
  source: "crowd_ble";
  bucketStart: Date;
  cell: string;                // geohash7 or "none" when no observer position was available
  firstObservedAt: Date;
  lastObservedAt: Date;
  observationCount: number;
  distinctScannerCount: number;
  scannerDigests: string[];    // keyed digests of scanner principals; never exposed
  attestedObservationCount: number;
  location?: { ciphertext: string; iv: string; tag: string };
  accuracyM?: number;
  locationBasis: "observer_position_near_beacon" | "no_observer_position";
  confidence: number;
  state: SightingState;
  riskFlags: string[];
  notifiedStates: string[];
  legalHold: { active: boolean; reason?: string; setBy?: string; setAt?: Date; releasedAt?: Date };
  retention: { caseClosedAt?: Date; retainUntil?: Date };
  createdAt: Date;
  updatedAt: Date;
}
