/** Recovery network on the phone: queue bounds, signed-upload retry, capabilities and orchestration. */
import CryptoJS from "crypto-js";
import { ObservationQueue, QUEUE_LIMITS, type QueueStorage } from "../services/recoveryNetwork/observationQueue";
import { flushObservations, nextBackoff } from "../services/recoveryNetwork/uploader";
import { assessCapabilities, type PlatformFacts } from "../services/recoveryNetwork/capabilities";
import { createRecoveryNetworkService, POSITION_MATCH_WINDOW_MS, type RecoveryNetworkDeps } from "../services/recoveryNetwork/service";
import { beaconToken, parseSecret, SIMTRACE_BEACON_SERVICE_UUID, tokenToUuid } from "../services/recoveryNetwork/beaconProtocol";

jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(), AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1 }));
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { sealQueue, openQueue } = require("../services/recoveryNetwork/secureStorage");

const T0 = Date.parse("2026-12-01T12:00:00Z");
const TOKEN_A = "1bb33cbd1d8b6fce31a121efb15ec9ee";
const TOKEN_B = "0f0e0d0c0b0a09080706050403020100";

function memoryStorage(): QueueStorage & { value: string | null } {
  const s = { value: null as string | null, async load() { return s.value; }, async save(v: string) { s.value = v; }, async clear() { s.value = null; } };
  return s;
}
const obs = (ref: string, token: string, atMs: number, extra: object = {}) => ({ eventRef: `ref_${ref}_0000`, token, observedAt: new Date(atMs).toISOString(), ...extra });

describe("observation queue", () => {
  it("deduplicates a token within the window, bounds age and size, and batches oldest first", async () => {
    const queue = new ObservationQueue(memoryStorage(), { ...QUEUE_LIMITS, maxItems: 3, batchSize: 2 });
    expect(await queue.add(obs("1", TOKEN_A, T0), T0)).toBe(true);
    expect(await queue.add(obs("2", TOKEN_A, T0 + 60_000), T0)).toBe(false); // same token within 5 min
    expect(await queue.add(obs("3", TOKEN_A, T0 - 24 * 3600 * 1000), T0)).toBe(false); // too old for the server
    expect(await queue.add({ ...obs("4", "not-a-token", T0) }, T0)).toBe(false);
    for (let i = 0; i < 4; i += 1) await queue.add(obs(`b${i}`, TOKEN_B, T0 + (i + 1) * 6 * 60_000), T0 + 30 * 60_000);
    expect(queue.size()).toBe(3); // capped: oldest dropped
    const batch = await queue.nextBatch(T0 + 30 * 60_000);
    expect(batch.map((b) => b.eventRef)).toEqual(["ref_b1_0000", "ref_b2_0000"]);
  });

  it("settles every item the server answered and keeps unanswered ones", async () => {
    const queue = new ObservationQueue(memoryStorage());
    await queue.add(obs("1", TOKEN_A, T0), T0);
    await queue.add(obs("2", TOKEN_B, T0), T0);
    const totals = await queue.applyResults([{ eventRef: "ref_1_0000", status: "rejected", code: "STALE" }]);
    expect(totals).toEqual({ accepted: 0, duplicate: 0, rejected: 1 });
    expect(queue.snapshot().map((o) => o.eventRef)).toEqual(["ref_2_0000"]);
  });

  it("survives corrupted storage without crashing", async () => {
    const storage = memoryStorage(); storage.value = "{not json";
    const queue = new ObservationQueue(storage);
    await queue.load();
    expect(queue.size()).toBe(0);
  });

  it("encrypts at rest and detects tampering", () => {
    const keys = { enc: "00".repeat(32), mac: "11".repeat(32) };
    const sealed = sealQueue(JSON.stringify([obs("1", TOKEN_A, T0, { latitude: -1.28, longitude: 36.81 })]), keys, "22".repeat(16));
    expect(sealed).not.toContain("36.81");
    expect(JSON.parse(openQueue(sealed, keys))[0].latitude).toBe(-1.28);
    const tampered = JSON.parse(sealed); tampered.c = tampered.c.replace(/^./, (ch: string) => (ch === "A" ? "B" : "A"));
    expect(() => openQueue(JSON.stringify(tampered), keys)).toThrow(/integrity/);
  });
});

describe("signed upload with retry", () => {
  async function queueWith(n: number) {
    const queue = new ObservationQueue(memoryStorage());
    for (let i = 0; i < n; i += 1) await queue.add(obs(`${i}`, i % 2 ? TOKEN_A : TOKEN_B, T0 + i * 6 * 60_000), T0 + n * 6 * 60_000);
    return queue;
  }

  it("uploads in batches and removes settled items", async () => {
    const queue = await queueWith(3);
    const post = jest.fn(async (_id: string, items: any[]) => ({ results: items.map((o) => ({ eventRef: o.eventRef, status: "accepted" as const })) }));
    const { outcome, backoff } = await flushObservations({ queue, scannerId: "s1", nowMs: T0 + 20 * 60_000, backoff: { failures: 0, retryAt: 0 }, transport: { isOnline: async () => true, postObservations: post } });
    expect(outcome).toMatchObject({ kind: "uploaded", accepted: 3, remaining: 0 });
    expect(backoff.failures).toBe(0);
  });

  it("waits offline and backs off exponentially on failure, honouring Retry-After", async () => {
    const queue = await queueWith(1);
    expect((await flushObservations({ queue, scannerId: "s1", nowMs: T0, backoff: { failures: 0, retryAt: 0 }, transport: { isOnline: async () => false, postObservations: jest.fn() } })).outcome.kind).toBe("offline");
    const failing = { isOnline: async () => true, postObservations: jest.fn(async () => { throw Object.assign(new Error("x"), { response: { status: 429, headers: { "retry-after": "600" }, data: {} } }); }) };
    const first = await flushObservations({ queue, scannerId: "s1", nowMs: T0, backoff: { failures: 0, retryAt: 0 }, transport: failing });
    expect(first.outcome.kind).toBe("failed");
    expect(first.backoff.retryAt - T0).toBeGreaterThanOrEqual(600_000);
    expect((await flushObservations({ queue, scannerId: "s1", nowMs: T0 + 1000, backoff: first.backoff, transport: failing })).outcome.kind).toBe("backoff");
    expect(queue.size()).toBe(1); // nothing lost
    const growth = [1, 2, 3, 4].map((f) => nextBackoff({ failures: f - 1, retryAt: 0 }, 0).retryAt);
    expect(growth[3]).toBeGreaterThan(growth[0]);
  });

  it("ends participation and clears the queue when the server revokes the scanner", async () => {
    const queue = await queueWith(2);
    const revoked = { isOnline: async () => true, postObservations: jest.fn(async () => { throw Object.assign(new Error("x"), { response: { status: 401, data: { errorCode: "SCANNER_REVOKED" } } }); }) };
    const { outcome } = await flushObservations({ queue, scannerId: "s1", nowMs: T0 + 20 * 60_000, backoff: { failures: 0, retryAt: 0 }, transport: revoked });
    expect(outcome).toEqual({ kind: "participation_ended", code: "SCANNER_REVOKED" });
    expect(queue.size()).toBe(0);
  });

  it("does not treat a signature/clock failure as revocation", async () => {
    const queue = await queueWith(1);
    const skew = { isOnline: async () => true, postObservations: jest.fn(async () => { throw Object.assign(new Error("x"), { response: { status: 401, data: { errorCode: "INSTALLATION_SIGNATURE_INVALID" } } }); }) };
    const { outcome } = await flushObservations({ queue, scannerId: "s1", nowMs: T0 + 20 * 60_000, backoff: { failures: 0, retryAt: 0 }, transport: skew });
    expect(outcome.kind).toBe("failed");
    expect(queue.size()).toBe(1);
  });
});

describe("capability assessment", () => {
  const base: PlatformFacts = { platform: "android", osVersion: 34, nativeModule: true, bluetoothOn: true, advertiserHardware: true, batteryOptimizationExempt: true, permissions: { bluetoothScan: true, bluetoothAdvertise: true, locationWhenInUse: true, locationBackground: true } };

  it("reports Android as fully capable only with every permission and no battery restriction", () => {
    expect(assessCapabilities(base)).toMatchObject({ advertise: "supported", scanForeground: "supported", scanBackground: "supported", attachLocation: "supported", declaredBackgroundCapability: "supported" });
    expect(assessCapabilities({ ...base, batteryOptimizationExempt: false }).scanBackground).toBe("restricted_by_platform");
    expect(assessCapabilities({ ...base, permissions: { ...base.permissions, locationWhenInUse: false } }).scanForeground).toBe("permission_required");
    expect(assessCapabilities({ ...base, advertiserHardware: false }).advertise).toBe("unsupported");
    expect(assessCapabilities({ ...base, bluetoothOn: false }).advertise).toBe("bluetooth_off");
  });

  it("never claims iOS background advertising or unrestricted background scanning", () => {
    const ios = assessCapabilities({ ...base, platform: "ios", osVersion: 17 });
    expect(ios.advertise).toBe("foreground_only");
    expect(ios.scanBackground).toBe("restricted_by_platform");
    expect(ios.declaredBackgroundCapability).toBe("restricted_by_platform");
  });

  it("reports nothing as supported without the native module (Expo Go) or off-platform", () => {
    expect(assessCapabilities({ ...base, nativeModule: false })).toMatchObject({ advertise: "unsupported", scanForeground: "unsupported" });
    expect(assessCapabilities({ ...base, platform: "web" }).declaredBackgroundCapability).toBe("unsupported");
  });
});

describe("recovery network orchestration", () => {
  const SECRET_HEX = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";
  const SECRET_B64URL = CryptoJS.enc.Base64.stringify(CryptoJS.enc.Hex.parse(SECRET_HEX)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  function harness(overrides: Partial<RecoveryNetworkDeps> = {}) {
    let now = 1796112000 * 1000 + 5_000;
    const scheduled: Array<{ cb: () => void; at: number }> = [];
    const saved: Record<string, any> = {};
    const native = {
      startAdvertising: jest.fn(async () => true), stopAdvertising: jest.fn(async () => true),
      startForegroundScan: jest.fn(async () => true), stopForegroundScan: jest.fn(async () => true),
      startBackgroundScan: jest.fn(async () => true), stopBackgroundScan: jest.fn(async () => true),
      drainBackgroundResults: jest.fn(async () => [] as any[]), clearBackgroundResults: jest.fn(async () => true),
    };
    const api = {
      consent: jest.fn(async () => ({ consentVersion: "recovery-network-2026-12" })),
      provisionBeacon: jest.fn(async () => ({ credential: { keyVersion: 1, rotationPeriodSeconds: 900, expiresAt: "2027-06-01T00:00:00Z" }, secret: SECRET_B64URL })),
      beaconStatus: jest.fn(async () => ({ credential: { keyVersion: 1, status: "active", expiresAt: "2027-06-01T00:00:00Z" } })),
      registerScanner: jest.fn(async () => ({ scanner: { scannerId: "scanner-1", expiresAt: "2027-06-01T00:00:00Z" } })),
      withdrawScanner: jest.fn(async () => ({})),
      uploadObservations: jest.fn(async (_r: any, _s: string, items: any[]) => ({ results: items.map((o: any) => ({ eventRef: o.eventRef, status: "accepted" as const })) })),
    };
    const queue = new ObservationQueue(memoryStorage());
    let ref = 0;
    const deps: RecoveryNetworkDeps = {
      now: () => now,
      randomRef: async () => `ref_${(ref += 1).toString().padStart(8, "0")}`,
      installation: async () => ({ installationId: "inst-1", keyAlias: "a", keyId: "k", storage: "android_strongbox" }),
      capabilities: async () => assessCapabilities({ platform: "android", osVersion: 34, nativeModule: true, bluetoothOn: true, advertiserHardware: true, batteryOptimizationExempt: true, permissions: { bluetoothScan: true, bluetoothAdvertise: true, locationWhenInUse: true, locationBackground: true } }),
      isOnline: async () => true,
      lastPosition: async () => ({ latitude: -1.2864, longitude: 36.8172, accuracyM: 20, timestampMs: now }),
      api, native, queue,
      store: {
        saveBeacon: async (b) => { saved[`b:${b.deviceId}`] = b; }, loadBeacon: async (id) => saved[`b:${id}`] ?? null, deleteBeacon: async (id) => { delete saved[`b:${id}`]; },
        saveScanner: async (s) => { saved.scanner = s; }, loadScanner: async () => saved.scanner ?? null, deleteScanner: async () => { delete saved.scanner; },
      },
      schedule: (cb, delay) => { const item = { cb, at: now + delay }; scheduled.push(item); return () => { scheduled.splice(scheduled.indexOf(item), 1); }; },
      ...overrides,
    };
    return { service: createRecoveryNetworkService(deps), native, api, queue, saved, scheduled, advance: (ms: number) => { now += ms; }, getNow: () => now };
  }

  it("advertises the current epoch token and rotates at the next global boundary", async () => {
    const h = harness();
    expect(await h.service.startAdvertising("dev-1")).toEqual({ state: "advertising", keyVersion: 1 });
    const epoch = Math.floor(h.getNow() / 1000 / 900);
    expect(h.native.startAdvertising).toHaveBeenLastCalledWith(tokenToUuid(beaconToken(parseSecret(SECRET_HEX, "hex"), 1, epoch)));
    expect(h.saved["b:dev-1"].secret).toBe(SECRET_B64URL);
    expect(h.scheduled).toHaveLength(1);
    h.advance(h.scheduled[0].at - h.getNow());
    h.scheduled[0].cb();
    await new Promise<void>((r) => setImmediate(() => r()));
    expect(h.native.startAdvertising).toHaveBeenLastCalledWith(tokenToUuid(beaconToken(parseSecret(SECRET_HEX, "hex"), 1, epoch + 1)));
    expect(h.api.provisionBeacon).toHaveBeenCalledTimes(1); // secret fetched once
  });

  it("stops and forgets the secret when the server no longer reports an active credential", async () => {
    const h = harness();
    await h.service.startAdvertising("dev-1");
    h.api.beaconStatus.mockResolvedValueOnce({ credential: null } as any);
    expect(await h.service.reconcileBeacon("dev-1")).toBe("stopped");
    expect(h.native.stopAdvertising).toHaveBeenCalled();
    expect(h.saved["b:dev-1"]).toBeUndefined();
  });

  it("joins only with the consent version the user was shown", async () => {
    const h = harness();
    await expect(h.service.joinScanning({ consentVersionShown: "old-version", backgroundScanning: true })).rejects.toThrow(/terms have changed/);
    expect(h.api.registerScanner).not.toHaveBeenCalled();
    await h.service.joinScanning({ consentVersionShown: "recovery-network-2026-12", backgroundScanning: true, userId: "u1" });
    expect(h.api.registerScanner).toHaveBeenCalledWith(expect.anything(), { consentVersion: "recovery-network-2026-12", backgroundScanning: true, backgroundCapability: "supported" });
    expect(h.native.startBackgroundScan).toHaveBeenCalled();
  });

  it("queues only SIMTRACE beacons, attaches position only near detection time, and uploads signed batches", async () => {
    const h = harness();
    expect(await h.service.recordDetection({ serviceUuids: [SIMTRACE_BEACON_SERVICE_UUID, tokenToUuid(TOKEN_A)], rssi: -70, timestampMs: h.getNow() })).toBe(false); // not participating yet
    await h.service.joinScanning({ consentVersionShown: "recovery-network-2026-12", backgroundScanning: false });
    expect(await h.service.recordDetection({ serviceUuids: ["11111111-2222-4333-8444-555555555555"], rssi: -60, timestampMs: h.getNow() })).toBe(false);
    expect(await h.service.recordDetection({ serviceUuids: [SIMTRACE_BEACON_SERVICE_UUID, tokenToUuid(TOKEN_A)], rssi: -70, timestampMs: h.getNow() })).toBe(true);
    const stale = h.getNow() - POSITION_MATCH_WINDOW_MS - 1000;
    expect(await h.service.recordDetection({ serviceUuids: [SIMTRACE_BEACON_SERVICE_UUID, tokenToUuid(TOKEN_B)], rssi: -80, timestampMs: stale })).toBe(true);
    const [withPosition, withoutPosition] = h.queue.snapshot().sort((a, b) => (a.token === TOKEN_A ? -1 : 1));
    expect(withPosition).toMatchObject({ token: TOKEN_A, latitude: -1.2864, horizontalAccuracyM: 20, locationIsMock: false });
    expect(withoutPosition.latitude).toBeUndefined();
    const outcome = await h.service.flush();
    expect(outcome).toMatchObject({ kind: "uploaded", accepted: 2 });
    expect(h.api.uploadObservations).toHaveBeenCalledWith(expect.objectContaining({ installationId: "inst-1" }), "scanner-1", expect.any(Array));
  });

  it("withdraws locally even when offline and clears every buffer", async () => {
    const h = harness();
    await h.service.joinScanning({ consentVersionShown: "recovery-network-2026-12", backgroundScanning: true });
    await h.service.recordDetection({ serviceUuids: [SIMTRACE_BEACON_SERVICE_UUID, tokenToUuid(TOKEN_A)], rssi: -70, timestampMs: h.getNow() });
    h.api.withdrawScanner.mockRejectedValueOnce(new Error("offline"));
    expect(await h.service.leaveScanning()).toEqual({ serverConfirmed: false });
    expect(h.native.stopBackgroundScan).toHaveBeenCalled();
    expect(h.native.clearBackgroundResults).toHaveBeenCalled();
    expect(h.queue.size()).toBe(0);
    expect(h.saved.scanner).toBeUndefined();
    expect(await h.service.recordDetection({ serviceUuids: [SIMTRACE_BEACON_SERVICE_UUID, tokenToUuid(TOKEN_B)], rssi: -70, timestampMs: h.getNow() })).toBe(false);
  });
});
