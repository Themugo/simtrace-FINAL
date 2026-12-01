/**
 * Recovery-network orchestration on the phone (dependencies injected; see ./runtime.ts).
 *
 * Advertiser: the protected device's own bound installation fetches its beacon secret once
 * (signed request), keeps it in the keystore and advertises the token for the current global
 * epoch, re-deriving it at every rotation instant. It stops and deletes the secret as soon as the
 * server reports the credential is no longer active (protection withdrawn, revoked or expired).
 *
 * Scanner: opt-in only, with the consent version the user was shown. Detections are queued
 * (encrypted, bounded) and uploaded through signed requests with backoff. The phone's position is
 * attached only when a fix exists close to the detection time. Withdrawal stops scanning, clears
 * buffers and the queue, and notifies the server through the account session.
 */
import { beaconToken, epochOf, msUntilNextEpoch, parseSecret, tokenFromAdvertisement, tokenToUuid } from "./beaconProtocol";
import type { CapabilityReport } from "./capabilities";
import type { ObservationQueue, QueuedObservation } from "./observationQueue";
import { flushObservations, type UploadOutcome } from "./uploader";
import type { StoredBeacon, StoredScanner } from "./secureStorage";
import type { InstallationRecord } from "../installationIdentity";
import type { RawBeaconEvent } from "../../../modules/simtrace-recovery-beacon";

export interface Position { latitude: number; longitude: number; accuracyM?: number; timestampMs: number; mocked?: boolean }

export interface RecoveryNetworkDeps {
  now(): number;
  randomRef(): Promise<string>;
  installation(): Promise<InstallationRecord | null>;
  capabilities(): Promise<CapabilityReport>;
  isOnline(): Promise<boolean>;
  lastPosition(): Promise<Position | null>;
  api: {
    consent(): Promise<{ consentVersion: string }>;
    provisionBeacon(record: InstallationRecord, deviceId: string): Promise<{ credential: { keyVersion: number; rotationPeriodSeconds: number; expiresAt: string }; secret: string }>;
    beaconStatus(record: InstallationRecord, deviceId: string): Promise<{ credential: { keyVersion: number; status: string; expiresAt: string } | null }>;
    registerScanner(record: InstallationRecord, input: { consentVersion: string; backgroundScanning: boolean; backgroundCapability: string }): Promise<{ scanner: { scannerId: string; expiresAt?: string } }>;
    withdrawScanner(scannerId: string): Promise<unknown>;
    uploadObservations(record: InstallationRecord, scannerId: string, observations: QueuedObservation[]): Promise<{ results: Array<{ eventRef: string; status: "accepted" | "duplicate" | "rejected"; code?: string }> }>;
  };
  native: {
    startAdvertising(tokenUuid: string): Promise<unknown>;
    stopAdvertising(): Promise<unknown>;
    startForegroundScan(): Promise<unknown>;
    stopForegroundScan(): Promise<unknown>;
    startBackgroundScan(): Promise<unknown>;
    stopBackgroundScan(): Promise<unknown>;
    drainBackgroundResults(): Promise<RawBeaconEvent[]>;
    clearBackgroundResults(): Promise<unknown>;
  } | null;
  store: {
    saveBeacon(beacon: StoredBeacon): Promise<void>;
    loadBeacon(deviceId: string): Promise<StoredBeacon | null>;
    deleteBeacon(deviceId: string): Promise<void>;
    saveScanner(state: StoredScanner): Promise<void>;
    loadScanner(): Promise<StoredScanner | null>;
    deleteScanner(): Promise<void>;
  };
  queue: ObservationQueue;
  schedule(callback: () => void, delayMs: number): () => void;
}

/** A position is attached only if it was fixed within this window around the detection. */
export const POSITION_MATCH_WINDOW_MS = 2 * 60 * 1000;

export function createRecoveryNetworkService(deps: RecoveryNetworkDeps) {
  let cancelRotation: (() => void) | null = null;
  let advertisingDeviceId: string | null = null;

  async function requireInstallation(): Promise<InstallationRecord> {
    const record = await deps.installation();
    if (!record) throw new Error("Enroll this phone with SIMTRACE first. The recovery network needs this phone's secure installation key.");
    return record;
  }

  /* ── Advertiser ─────────────────────────────────────────────────────────────────────── */
  async function applyToken(beacon: StoredBeacon): Promise<string> {
    const epoch = epochOf(deps.now(), beacon.rotationPeriodSeconds);
    const token = beaconToken(parseSecret(beacon.secret), beacon.keyVersion, epoch);
    await deps.native!.startAdvertising(tokenToUuid(token));
    cancelRotation?.();
    cancelRotation = deps.schedule(() => { void rotate(beacon.deviceId); }, msUntilNextEpoch(deps.now(), beacon.rotationPeriodSeconds) + 250);
    return token;
  }

  async function rotate(deviceId: string): Promise<void> {
    const beacon = await deps.store.loadBeacon(deviceId);
    if (!beacon || Date.parse(beacon.expiresAt) <= deps.now()) { await stopAdvertising(deviceId, { forgetSecret: true }); return; }
    await applyToken(beacon);
  }

  async function startAdvertising(deviceId: string): Promise<{ state: "advertising" | "unsupported"; keyVersion?: number }> {
    if (!deps.native) return { state: "unsupported" };
    const caps = await deps.capabilities();
    if (caps.advertise === "unsupported") return { state: "unsupported" };
    const record = await requireInstallation();
    let beacon = await deps.store.loadBeacon(deviceId);
    if (!beacon || Date.parse(beacon.expiresAt) <= deps.now()) {
      const issued = await deps.api.provisionBeacon(record, deviceId);
      beacon = { deviceId, secret: issued.secret, keyVersion: issued.credential.keyVersion, rotationPeriodSeconds: issued.credential.rotationPeriodSeconds, expiresAt: issued.credential.expiresAt };
      parseSecret(beacon.secret); // reject a malformed secret before storing it
      await deps.store.saveBeacon(beacon);
    }
    advertisingDeviceId = deviceId;
    await applyToken(beacon);
    return { state: "advertising", keyVersion: beacon.keyVersion };
  }

  async function stopAdvertising(deviceId: string, options: { forgetSecret: boolean }): Promise<void> {
    cancelRotation?.(); cancelRotation = null;
    if (advertisingDeviceId === deviceId || advertisingDeviceId === null) await deps.native?.stopAdvertising();
    advertisingDeviceId = null;
    if (options.forgetSecret) await deps.store.deleteBeacon(deviceId);
  }

  /** Server is authoritative: stop and forget the secret unless the stored key version is active. */
  async function reconcileBeacon(deviceId: string): Promise<"active" | "stopped"> {
    const stored = await deps.store.loadBeacon(deviceId);
    if (!stored) return "stopped";
    const record = await requireInstallation();
    const { credential } = await deps.api.beaconStatus(record, deviceId);
    if (!credential || credential.status !== "active" || credential.keyVersion !== stored.keyVersion) {
      await stopAdvertising(deviceId, { forgetSecret: true });
      return "stopped";
    }
    return "active";
  }

  /* ── Scanner ────────────────────────────────────────────────────────────────────────── */
  async function joinScanning(input: { consentVersionShown: string; backgroundScanning: boolean; userId?: string }): Promise<{ scannerId: string; background: boolean }> {
    if (!deps.native) throw new Error("This build of the app cannot scan for recovery beacons.");
    const caps = await deps.capabilities();
    if (caps.scanForeground !== "supported") throw new Error("Bluetooth scanning is not available. Check Bluetooth and permissions.");
    const { consentVersion } = await deps.api.consent();
    if (consentVersion !== input.consentVersionShown) throw new Error("The participation terms have changed. Please review them again.");
    const record = await requireInstallation();
    const background = input.backgroundScanning && (caps.scanBackground === "supported" || caps.scanBackground === "restricted_by_platform");
    const { scanner } = await deps.api.registerScanner(record, { consentVersion, backgroundScanning: background, backgroundCapability: caps.declaredBackgroundCapability });
    await deps.store.saveScanner({ scannerId: scanner.scannerId, userId: input.userId, consentVersion, backgroundScanning: background, expiresAt: scanner.expiresAt });
    await deps.native.startForegroundScan();
    if (background) await deps.native.startBackgroundScan();
    return { scannerId: scanner.scannerId, background };
  }

  /** Stops locally first (always succeeds offline), then tells the server. */
  async function leaveScanning(): Promise<{ serverConfirmed: boolean }> {
    const state = await deps.store.loadScanner();
    await deps.native?.stopForegroundScan().catch(() => undefined);
    await deps.native?.stopBackgroundScan().catch(() => undefined);
    await deps.native?.clearBackgroundResults().catch(() => undefined);
    await deps.queue.clear();
    await deps.store.deleteScanner();
    if (!state) return { serverConfirmed: true };
    try { await deps.api.withdrawScanner(state.scannerId); return { serverConfirmed: true }; }
    catch { return { serverConfirmed: false }; } // the server also expires idle participation
  }

  function positionFor(observedMs: number, position: Position | null): Pick<QueuedObservation, "latitude" | "longitude" | "horizontalAccuracyM" | "locationIsMock"> {
    if (!position || Math.abs(position.timestampMs - observedMs) > POSITION_MATCH_WINDOW_MS) return {};
    return { latitude: position.latitude, longitude: position.longitude, horizontalAccuracyM: position.accuracyM, locationIsMock: position.mocked === true };
  }

  async function recordDetection(event: RawBeaconEvent, position?: Position | null): Promise<boolean> {
    const state = await deps.store.loadScanner();
    if (!state) return false; // not participating: never record
    const token = tokenFromAdvertisement({ serviceUuids: event.serviceUuids, localName: event.localName });
    if (!token) return false;
    const observedMs = Number.isFinite(event.timestampMs) ? Math.min(event.timestampMs, deps.now()) : deps.now();
    const observation: QueuedObservation = {
      eventRef: await deps.randomRef(),
      token,
      observedAt: new Date(observedMs).toISOString(),
      rssiDbm: Number.isFinite(event.rssi) ? event.rssi : undefined,
      ...positionFor(observedMs, position === undefined ? await deps.lastPosition() : position),
    };
    return deps.queue.add(observation, deps.now());
  }

  async function drainBackground(): Promise<number> {
    if (!deps.native || !(await deps.store.loadScanner())) return 0;
    const events = await deps.native.drainBackgroundResults();
    const position = events.length ? await deps.lastPosition() : null;
    let added = 0;
    for (const event of events) if (await recordDetection(event, position)) added += 1;
    return added;
  }

  async function flush(): Promise<UploadOutcome> {
    const state = await deps.store.loadScanner();
    if (!state) return { kind: "idle" };
    const record = await deps.installation();
    if (!record) return { kind: "participation_ended", code: "INSTALLATION_MISSING" };
    const { outcome, backoff } = await flushObservations({
      queue: deps.queue, scannerId: state.scannerId, nowMs: deps.now(),
      backoff: state.backoff ?? { failures: 0, retryAt: 0 },
      transport: { isOnline: deps.isOnline, postObservations: (scannerId, observations) => deps.api.uploadObservations(record, scannerId, observations as QueuedObservation[]) },
    });
    if (outcome.kind === "participation_ended") {
      await deps.native?.stopForegroundScan().catch(() => undefined);
      await deps.native?.stopBackgroundScan().catch(() => undefined);
      await deps.store.deleteScanner();
    } else {
      await deps.store.saveScanner({ ...state, backoff });
    }
    return outcome;
  }

  return { startAdvertising, stopAdvertising, reconcileBeacon, joinScanning, leaveScanning, recordDetection, drainBackground, flush };
}

export type RecoveryNetworkService = ReturnType<typeof createRecoveryNetworkService>;
