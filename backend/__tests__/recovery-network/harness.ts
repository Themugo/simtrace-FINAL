/**
 * Test harness for the recovery network.
 *
 * REAL: enrollment installation identity, ES256 signed requests, timestamp/nonce replay
 * protection, recovery-network services and routers, beacon cryptography, key wrapping.
 * IN-MEMORY: persistence (MemoryCollection enforcing the production unique indexes and validating
 * every write against the production Mongoose schemas) — a mongod binary is unavailable in the
 * build environment, so this is not a MongoDB integration test.
 * FAKE PORTS: canonical device registry and recovery-case port (behaviour mirrors the Mongo
 * wiring in services/recoveryNetwork/wiring.ts), notification outbox and audit sinks.
 */
import crypto from "node:crypto";
import express from "express";
import request from "supertest";
import { createEnrollmentRouters } from "../../src/routes/enrollment.routes.js";
import { createRecoveryNetworkRouters } from "../../src/routes/deviceDetection.routes.js";
import { errorMiddleware } from "../../src/middleware/error.middleware.js";
import { MemoryCollection } from "../../src/services/enrollment/store.js";
import { DeviceRecoveryProfile } from "../../src/models/deviceRecoveryProfile.model.js";
import { DetectionScanner } from "../../src/models/detectionScanner.model.js";
import { BeaconTokenIndex, DeviceBeaconCredential } from "../../src/models/deviceBeaconCredential.model.js";
import { DeviceDetectionObservation } from "../../src/models/deviceDetectionObservation.model.js";
import { RecoverySighting } from "../../src/models/recoverySighting.model.js";
import { defaultRecoveryNetworkConfig, type RecoveryCaseSummary, type RecoveryNetworkDeps, type RecoveryNotification } from "../../src/services/recoveryNetwork/context.js";
import { EnvelopeKeyProvider } from "../../src/services/recoveryNetwork/keyProvider.js";
import { hashDeviceIdentifier } from "../../src/services/deviceIdentifier.service.js";
import { createHarness, enrollInstallation, signedPost, testAuthenticate, TestClient, uid, type Harness } from "../enrollment/harness.js";

export const TEST_KEK = Buffer.from("8f3a6c1e2d4b5a69788796a5b4c3d2e1f0e1d2c3b4a5968778695a4b3c2d1e0f", "hex");

class FakeCases {
  readonly cases = new Map<string, RecoveryCaseSummary>();
  async getById(id: string) { return this.cases.get(id) ?? null; }
  async findActiveForDevice(deviceId: string) { return [...this.cases.values()].find((c) => c.deviceId === deviceId && c.active) ?? null; }
  async listActiveWithNetworkSearch() { return [...this.cases.values()].filter((c) => c.active && c.networkSearchEnabled); }
  async listForOwner(ownerId: string) { return [...this.cases.values()].filter((c) => c.ownerId === ownerId); }
  async setNetworkSearch(id: string, enabled: boolean) { const c = this.cases.get(id); if (c) c.networkSearchEnabled = enabled; }
  async setLegalHold(id: string, hold: { active: boolean }) { const c = this.cases.get(id); if (c) c.legalHold = hold.active; }
}

/** AES-256-GCM with a fixed test key (production uses LOCATION_ENCRYPTION_KEY). */
const LOCATION_KEY = crypto.createHash("sha256").update("recovery-network-test-location-key").digest();
const locations = {
  encrypt(latitude: number, longitude: number) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", LOCATION_KEY, iv);
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ latitude, longitude })), cipher.final()]);
    return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
  },
  decrypt(point: { ciphertext: string; iv: string; tag: string }) {
    const decipher = crypto.createDecipheriv("aes-256-gcm", LOCATION_KEY, Buffer.from(point.iv, "base64"));
    decipher.setAuthTag(Buffer.from(point.tag, "base64"));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(point.ciphertext, "base64")), decipher.final()]).toString("utf8"));
  },
};

export interface NetworkHarness {
  h: Harness;
  deps: RecoveryNetworkDeps;
  app: express.Express;
  cases: FakeCases;
  notifications: RecoveryNotification[];
  audit: Array<Record<string, unknown>>;
  advance(seconds: number): void;
}

export function createNetworkHarness(): NetworkHarness {
  const h = createHarness();
  // Recovery-network fixtures operate on verified, owned devices with imeiHash.
  const devices = h.devices;
  const cases = new FakeCases();
  const notifications: RecoveryNotification[] = [];
  const audit: Array<Record<string, unknown>> = [];
  const config = defaultRecoveryNetworkConfig();
  const keys = new EnvelopeKeyProvider(TEST_KEK);
  const deps: RecoveryNetworkDeps = {
    profiles: new MemoryCollection("device_recovery_profiles", [
      { name: "deviceId", fields: ["deviceId"] },
      { name: "installationId", fields: ["installationId"], partialFilter: { installationId: { $exists: true }, status: "protected" } },
    ], DeviceRecoveryProfile),
    scanners: new MemoryCollection("detection_scanners", [{ name: "installationId", fields: ["installationId"], partialFilter: { status: { $in: ["active", "suspended"] } } }], DetectionScanner),
    credentials: new MemoryCollection("device_beacon_credentials", [
      { name: "deviceId_keyVersion", fields: ["deviceId", "keyVersion"] },
      { name: "one_active_credential_per_device", fields: ["deviceId"], partialFilter: { status: "active" } },
    ], DeviceBeaconCredential),
    tokenIndex: new MemoryCollection("beacon_token_index", [], BeaconTokenIndex),
    observations: new MemoryCollection("device_detection_observations", [{ name: "eventRef", fields: ["eventRef"] }], DeviceDetectionObservation as any),
    sightings: new MemoryCollection("recovery_sightings", [{ name: "case_bucket_cell", fields: ["caseId", "bucketStart", "cell"] }], RecoverySighting),
    enrollment: () => h.deps,
    devices: {
      async getById(id) { const d = devices.records.get(id); return d ? { ...d } : null; },
      async listOwned(ownerId) { return [...devices.records.values()].filter((d) => d.ownerId === ownerId); },
      async identifierHashMatches(deviceId, hash) { return devices.records.get(deviceId)?.imeiHash === hash; },
    },
    cases,
    keys: () => keys,
    locations,
    async notify(input) { notifications.push(input); },
    async audit(entry) { audit.push(entry); },
    config,
    clock: () => new Date(h.now.value),
  };
  const enrollmentRouters = createEnrollmentRouters({ deps: () => h.deps, authenticate: testAuthenticate, requirePersistedAccount: (_q, _r, n) => n(), rateLimitPerMinute: 100_000 });
  const networkRouters = createRecoveryNetworkRouters({ deps: () => deps, authenticate: testAuthenticate, requirePersistedAccount: (_q, _r, n) => n(), rateLimitPerMinute: 100_000 });
  const app = express();
  app.use(express.json({ limit: "1mb", verify: (req, _res, buffer) => { (req as any).rawBody = Buffer.from(buffer); } }));
  app.use("/api/enrollment", enrollmentRouters.enrollment);
  app.use("/api/recovery-network", networkRouters.network);
  app.use("/api/admin/recovery-network", networkRouters.admin);
  app.use(errorMiddleware);
  // Signed requests from TestClient go to h.app; point the harness at the combined app.
  (h as { app: express.Express }).app = app;
  return { h, deps, app, cases, notifications, audit, advance: (seconds) => { h.now.value = new Date(h.now.value.getTime() + seconds * 1000); } };
}

export const IMEI = "356938035643809";

/** An owner with a verified device and the device's own enrolled installation linked to it. */
export async function protectedOwner(n: NetworkHarness, options: { platform?: "android" | "ios"; protect?: boolean; imei?: string } = {}) {
  const owner = new TestClient(n.h, uid(), "user", options.platform ?? "android");
  await enrollInstallation(owner);
  const device = n.h.devices.seed(options.imei ?? IMEI, owner.userId);
  (device as any).make = "Samsung";
  const link = await signedPost(owner, "/api/enrollment/consumer/link-device", { deviceId: device.id });
  if (link.status !== 200) throw new Error(`link failed ${link.status} ${JSON.stringify(link.body)}`);
  if (options.protect !== false) {
    const response = await request(n.app).put(`/api/recovery-network/devices/${device.id}/protection`).set(owner.auth())
      .send({ consent: true, consentVersion: n.deps.config.consentVersion, installationId: owner.installationId });
    if (response.status !== 200) throw new Error(`protect failed ${response.status} ${JSON.stringify(response.body)}`);
  }
  return { owner, device };
}

export async function provisionBeacon(_n: NetworkHarness, owner: TestClient, deviceId: string) {
  const response = await signedPost(owner, "/api/recovery-network/beacon/credentials", { deviceId });
  if (response.status !== 201) throw new Error(`provision failed ${response.status} ${JSON.stringify(response.body)}`);
  return { secret: Buffer.from(response.body.secret, "base64url"), keyVersion: response.body.credential.keyVersion as number, body: response.body };
}

/** Simulates the owner's lost-device report (the canonical route is DB-backed; see recovery.routes). */
export function openCase(n: NetworkHarness, ownerId: string, deviceId: string, overrides: Partial<RecoveryCaseSummary> = {}): RecoveryCaseSummary {
  const id = uid();
  const recoveryCase: RecoveryCaseSummary = {
    id, caseReference: `STR-2026-${id.toUpperCase()}`, deviceId, ownerId, status: "ACTIVE", active: true,
    activatedAt: new Date(n.h.now.value), legalHold: false, networkSearchEnabled: true, ...overrides,
  };
  n.cases.cases.set(id, recoveryCase);
  return recoveryCase;
}

export async function registeredScanner(n: NetworkHarness, options: { userId?: string; platform?: "android" | "ios" } = {}) {
  const client = new TestClient(n.h, options.userId ?? uid(), "user", options.platform ?? "android");
  await enrollInstallation(client);
  const response = await signedPost(client, "/api/recovery-network/scanners", { consent: true, consentVersion: n.deps.config.consentVersion, backgroundScanning: true, backgroundCapability: "supported" });
  if (response.status !== 201) throw new Error(`scanner failed ${response.status} ${JSON.stringify(response.body)}`);
  return { client, scannerId: response.body.scanner.scannerId as string };
}

let refCounter = 0;
export function observation(token: string, at: Date, extra: Record<string, unknown> = {}) {
  refCounter += 1;
  return { eventRef: `evt-${Date.now().toString(36)}-${refCounter}`, token, observedAt: at.toISOString(), latitude: -1.2864, longitude: 36.8172, horizontalAccuracyM: 15, rssiDbm: -70, ...extra };
}

export async function upload(_n: NetworkHarness, scanner: { client: TestClient; scannerId: string }, observations: unknown[], overrides: Parameters<TestClient["signedHeaders"]>[3] = {}) {
  return signedPost(scanner.client, "/api/recovery-network/observations", { scannerId: scanner.scannerId, observations }, overrides);
}

export { hashDeviceIdentifier, request, uid };
