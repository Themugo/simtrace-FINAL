/**
 * Dependency container for the recovery network (scanner trust, beacon credentials, detection
 * intake, matching and durable sightings). Services depend on narrow ports so the complete
 * logic runs against in-memory collections in tests and against MongoDB in production.
 */
import crypto from "node:crypto";
import type { DocCollection } from "../enrollment/store.js";
import type { EnrollmentDeps } from "../enrollment/context.js";
import type { BeaconKeyProvider } from "./keyProvider.js";
import type {
  BeaconCredentialDoc, BeaconTokenIndexDoc, DetectionObservationDoc, RecoveryProfileDoc, RecoverySightingDoc, ScannerDoc,
} from "./types.js";

export interface RecoveryDeviceSummary {
  id: string;
  ownerId: string | null;
  status: string;
  ownershipVerificationStatus?: string;
  make?: string;
  model?: string;
  deviceName?: string;
}

/** Read access to the canonical device registry (`devices`). */
export interface RecoveryDevicePort {
  getById(id: string): Promise<RecoveryDeviceSummary | null>;
  listOwned(ownerId: string): Promise<RecoveryDeviceSummary[]>;
  /** Constant-time comparison of a keyed identifier hash against the device's stored protected identifier. */
  identifierHashMatches(deviceId: string, identifierHash: string): Promise<boolean>;
}

export interface RecoveryCaseSummary {
  id: string;
  caseReference: string;
  deviceId: string;
  ownerId: string;
  status: string;
  active: boolean;
  activatedAt: Date;
  closedAt?: Date;
  assignedReviewerId?: string;
  legalHold: boolean;
  networkSearchEnabled: boolean;
}

/** Read/annotate access to the canonical recovery case (`lost_device_reports`). */
export interface RecoveryCasePort {
  getById(caseId: string): Promise<RecoveryCaseSummary | null>;
  findActiveForDevice(deviceId: string): Promise<RecoveryCaseSummary | null>;
  listActiveWithNetworkSearch(limit: number): Promise<RecoveryCaseSummary[]>;
  listForOwner(ownerId: string): Promise<RecoveryCaseSummary[]>;
  setNetworkSearch(caseId: string, enabled: boolean, reason?: string): Promise<void>;
  setLegalHold(caseId: string, hold: { active: boolean; reason?: string; actorId: string }): Promise<void>;
}

export interface LocationCipher {
  encrypt(latitude: number, longitude: number): { ciphertext: string; iv: string; tag: string };
  decrypt(point: { ciphertext: string; iv: string; tag: string }): { latitude: number; longitude: number };
}

export interface RecoveryNotification {
  recipientId: string;
  eventType: string;
  title: string;
  message: string;
  idempotencyKey: string;
  severity: "info" | "warning" | "error" | "critical";
  resourceUrl?: string;
  payload?: Record<string, unknown>;
}

export interface RecoveryNetworkConfig {
  consentVersion: string;
  rotationPeriodSeconds: number;
  credentialLifetimeDays: number;
  credentialGraceSeconds: number;
  scannerLifetimeDays: number;
  maxObservationAgeSeconds: number;
  maxFutureSkewSeconds: number;
  maxBatchSize: number;
  scannerHourlyLimit: number;
  tokenIndexLookbackSeconds: number;
  tokenIndexLookaheadSeconds: number;
  sightingBucketSeconds: number;
  maxPlausibleSpeedMps: number;
  maxUsableAccuracyM: number;
  unmatchedTelemetryTtlSeconds: number;
  matchedTelemetryTtlSeconds: number;
  sightingRetentionDaysAfterClose: number;
  candidateNotifyThrottleSeconds: number;
  corroborationMinDistinctScanners: number;
}

export function defaultRecoveryNetworkConfig(): RecoveryNetworkConfig {
  return {
    consentVersion: "recovery-network-2026-12",
    rotationPeriodSeconds: 900,
    credentialLifetimeDays: 180,
    credentialGraceSeconds: 24 * 3600,
    scannerLifetimeDays: 180,
    maxObservationAgeSeconds: 24 * 3600,
    maxFutureSkewSeconds: 300,
    maxBatchSize: 50,
    scannerHourlyLimit: 600,
    tokenIndexLookbackSeconds: 24 * 3600,
    tokenIndexLookaheadSeconds: 2 * 3600,
    sightingBucketSeconds: 600,
    maxPlausibleSpeedMps: 70,
    maxUsableAccuracyM: 2000,
    unmatchedTelemetryTtlSeconds: 7 * 24 * 3600,
    matchedTelemetryTtlSeconds: 90 * 24 * 3600,
    sightingRetentionDaysAfterClose: 365,
    candidateNotifyThrottleSeconds: 900,
    corroborationMinDistinctScanners: 2,
  };
}

export interface RecoveryNetworkDeps {
  profiles: DocCollection<RecoveryProfileDoc>;
  scanners: DocCollection<ScannerDoc>;
  credentials: DocCollection<BeaconCredentialDoc>;
  tokenIndex: DocCollection<BeaconTokenIndexDoc>;
  observations: DocCollection<DetectionObservationDoc>;
  sightings: DocCollection<RecoverySightingDoc>;
  /** Installation identity, signatures, nonces and attestations come from device enrollment. */
  enrollment: () => EnrollmentDeps;
  devices: RecoveryDevicePort;
  cases: RecoveryCasePort;
  keys: () => BeaconKeyProvider;
  locations: LocationCipher;
  notify(input: RecoveryNotification): Promise<void>;
  audit(entry: { actorId: string; action: string; resourceType: string; resourceId: string; metadata?: Record<string, unknown> }): Promise<void>;
  config: RecoveryNetworkConfig;
  clock: () => Date;
}

export interface NetworkActor { userId: string; role: string; ipAddress?: string }

export const newId = (): string => crypto.randomUUID();

export function isAdmin(actor: NetworkActor): boolean {
  return actor.role === "admin" || actor.role === "super_admin";
}

export function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * 1000);
}
