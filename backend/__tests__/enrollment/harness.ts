/**
 * Test harness for device enrollment.
 *
 * PERSISTENCE: in-memory collections (MemoryCollection) that enforce the production unique
 * indexes and validate every write against the production Mongoose schemas. This is NOT a
 * MongoDB integration test — a mongod binary is unavailable in the build environment.
 * AUTH: the default harness injects a header-based test authenticator in place of the
 * session-backed `authenticate`; tests that assert authentication behaviour use the real
 * middleware.
 * EXTERNAL PROVIDERS: Google Play Integrity and Apple App Attest are MOCKED (fake fetch /
 * synthetic PKI) and labelled as such in each test.
 */
import crypto from "node:crypto";
import express, { type RequestHandler } from "express";
import { Types } from "mongoose";
import { createEnrollmentRouters } from "../../src/routes/enrollment.routes.js";
import { errorMiddleware } from "../../src/middleware/error.middleware.js";
import { MemoryCollection } from "../../src/services/enrollment/store.js";
import { loadEnrollmentConfig, type CanonicalDeviceSummary, type EnrollmentDeps, type MembershipSummary, type OrganizationSummary } from "../../src/services/enrollment/context.js";
import { canonicalRequest, b64url, proofOfPossessionPayload } from "../../src/services/enrollment/crypto.js";
import { GooglePlayIntegrityVerifier, type PlayIntegrityVerifier } from "../../src/services/enrollment/attestation/playIntegrity.js";
import { AppleAppAttestVerifier, type AppAttestVerifier } from "../../src/services/enrollment/attestation/appAttest.js";
import { hashDeviceIdentifier } from "../../src/services/deviceIdentifier.service.js";
import {
  DeviceAttestation, DeviceCapability, DeviceEnrollment, DeviceEnrollmentChallenge, DeviceEnrollmentEvent, DeviceInstallation, DevicePermissionHistory,
  DeviceRiskEvent, EnterpriseDeviceAssignment, EnterpriseEnrollmentPolicy, EnterpriseManagementEvidence, InstallationRequestNonce,
} from "../../src/models/deviceEnrollment.model.js";
import { DeviceIdentifierObservation } from "../../src/models/deviceIdentifierObservation.model.js";

export const uid = () => new Types.ObjectId().toHexString();

export class FakeDevices {
  readonly records = new Map<string, CanonicalDeviceSummary & { imeiHash: string }>();
  async findByIdentifierHash(hash: string) { return [...this.records.values()].find((d) => d.imeiHash === hash) ?? null; }
  async getById(id: string) { return this.records.get(id) ?? null; }
  async register(input: { imei: string; ownerId: string | null; make?: string; model?: string; deviceName?: string }) {
    const imeiHash = hashDeviceIdentifier(input.imei);
    if ([...this.records.values()].some((d) => d.imeiHash === imeiHash)) {
      const { conflictError } = await import("../../src/services/deviceRegistration.service.js");
      throw conflictError();
    }
    const record = { id: uid(), ownerId: input.ownerId, status: "pending_verification", make: input.make, model: input.model, deviceName: input.deviceName, ownershipVerificationStatus: "not_submitted", imeiHash };
    this.records.set(record.id, record);
    return record;
  }
  seed(imei: string, ownerId: string | null) {
    const record = { id: uid(), ownerId, status: "active", imeiHash: hashDeviceIdentifier(imei), ownershipVerificationStatus: "verified" };
    this.records.set(record.id, record);
    return record;
  }
}

export class FakeOrganizations {
  orgs = new Map<string, OrganizationSummary>();
  members = new Map<string, MembershipSummary>();
  async getOrganization(id: string) { return this.orgs.get(id) ?? null; }
  async getMembership(orgId: string, userId: string) { return this.members.get(`${orgId}:${userId}`) ?? null; }
  async listMemberships(userId: string) {
    return [...this.members.entries()].filter(([key, m]) => key.endsWith(`:${userId}`) && m.status === "active").map(([key, m]) => ({ organizationId: key.split(":")[0], ...m }));
  }
  addOrg(verified = true, active = true) { const id = uid(); this.orgs.set(id, { id, name: `Org ${id.slice(-4)}`, verified, active }); return id; }
  addMember(orgId: string, userId: string, role = "member", status = "active") { this.members.set(`${orgId}:${userId}`, { role, status, permissions: [] }); }
}

export interface Harness {
  deps: EnrollmentDeps;
  app: express.Express;
  devices: FakeDevices;
  orgs: FakeOrganizations;
  auditLog: Array<Record<string, unknown>>;
  notifications: Array<Record<string, unknown>>;
  now: { value: Date };
  advance(seconds: number): void;
}

export function createHarness(options: {
  playIntegrity?: PlayIntegrityVerifier;
  appAttest?: AppAttestVerifier;
  authenticate?: RequestHandler;
  managementSecrets?: Record<string, string>;
} = {}): Harness {
  const now = { value: new Date("2026-12-01T09:00:00.000Z") };
  const devices = new FakeDevices();
  const orgs = new FakeOrganizations();
  const auditLog: Array<Record<string, unknown>> = [];
  const notifications: Array<Record<string, unknown>> = [];
  const config = loadEnrollmentConfig({ NODE_ENV: "test" } as NodeJS.ProcessEnv);
  config.managementWebhookSecrets = options.managementSecrets ?? {};
  const deps: EnrollmentDeps = {
    installations: new MemoryCollection("device_installations", [{ name: "keys.keyId", fields: ["keys.keyId"], partialFilter: { "keys.keyId": { $exists: true } } }], DeviceInstallation),
    challenges: new MemoryCollection("device_enrollment_challenges", [{ name: "challengeHash", fields: ["challengeHash"] }], DeviceEnrollmentChallenge),
    nonces: new MemoryCollection("installation_request_nonces", [], InstallationRequestNonce),
    enrollments: new MemoryCollection("device_enrollments", [{ name: "installation_track", fields: ["installationId", "track"] }], DeviceEnrollment),
    events: new MemoryCollection("device_enrollment_events", [{ name: "installation_sequence", fields: ["installationId", "sequence"] }], DeviceEnrollmentEvent),
    attestations: new MemoryCollection("device_attestations", [{ name: "evidenceDigest", fields: ["evidenceDigest"], partialFilter: { evidenceDigest: { $exists: true } } }], DeviceAttestation),
    capabilities: new MemoryCollection("device_capabilities", [], DeviceCapability),
    permissionHistory: new MemoryCollection("device_permission_history", [], DevicePermissionHistory),
    riskEvents: new MemoryCollection("device_risk_events", [{ name: "dedupeKey", fields: ["dedupeKey"], partialFilter: { dedupeKey: { $exists: true } } }], DeviceRiskEvent),
    assignments: new MemoryCollection("enterprise_device_assignments", [{ name: "current_device", fields: ["deviceId"], partialFilter: { isCurrent: true } }], EnterpriseDeviceAssignment),
    managementEvidence: new MemoryCollection("enterprise_management_evidence", [], EnterpriseManagementEvidence),
    policies: new MemoryCollection("enterprise_enrollment_policies", [{ name: "organizationId", fields: ["organizationId"] }], EnterpriseEnrollmentPolicy),
    identifierObservations: new MemoryCollection("deviceidentifierobservations", [], DeviceIdentifierObservation as any),
    devices,
    organizations: orgs,
    audit: { async write(entry) { const id = uid(); auditLog.push({ id, ...entry }); return id; } },
    notifications: { async notify(input) { notifications.push(input); } },
    playIntegrity: options.playIntegrity ?? new GooglePlayIntegrityVerifier(config.playIntegrity),
    appAttest: options.appAttest ?? new AppleAppAttestVerifier(config.appAttest),
    config,
    clock: () => new Date(now.value),
  };
  const routers = createEnrollmentRouters({
    deps: () => deps,
    authenticate: options.authenticate ?? testAuthenticate,
    requirePersistedAccount: (_req, _res, next) => next(),
    rateLimitPerMinute: 10_000,
  });
  const app = express();
  app.use(express.json({ limit: "10mb", verify: (req, _res, buffer) => { (req as any).rawBody = Buffer.from(buffer); } }));
  app.use("/api/enrollment", routers.enrollment);
  app.use("/api/enterprise", routers.enterprise);
  app.use("/api/admin/enrollment", routers.admin);
  app.use(errorMiddleware);
  return { deps, app, devices, orgs, auditLog, notifications, now, advance: (seconds) => { now.value = new Date(now.value.getTime() + seconds * 1000); } };
}

/** TEST-ONLY authenticator: `x-test-user: <userId>:<role>[:<iatSeconds>]`. Never mounted in production. */
export const testAuthenticate: RequestHandler = (req, _res, next) => {
  const header = req.get("x-test-user");
  if (!header) return next(Object.assign(new Error("Authentication token missing"), { name: "UnauthorizedError" }));
  const [id, role = "user"] = header.split(":");
  (req as any).user = { id, role };
  next();
};

// ── Simulated SIMTRACE client (what the mobile/web app does) ────────────────

export class TestClient {
  key = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  installationId?: string;
  /** iOS App Attest: produce an assertion over the canonical request (set once attested). */
  assert?: (canonical: string) => string;
  constructor(readonly h: Harness, readonly userId: string, readonly role = "user", readonly platform: "android" | "ios" | "web" = "web") {}

  get spki(): string { return (this.key.publicKey.export({ format: "der", type: "spki" }) as Buffer).toString("base64"); }
  get keyId(): string { return b64url(crypto.createHash("sha256").update(this.key.publicKey.export({ format: "der", type: "spki" }) as Buffer).digest()); }
  auth(): Record<string, string> { return { "x-test-user": `${this.userId}:${this.role}` }; }
  sign(payload: string, privateKey = this.key.privateKey): string { return crypto.sign("sha256", Buffer.from(payload), { key: privateKey, dsaEncoding: "der" }).toString("base64"); }

  signedHeaders(method: string, path: string, body?: unknown, overrides: Partial<{ timestamp: string; nonce: string; keyId: string; installationId: string; privateKey: crypto.KeyObject }> = {}) {
    const raw = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
    const timestamp = overrides.timestamp ?? String(this.h.now.value.getTime());
    const nonce = overrides.nonce ?? b64url(crypto.randomBytes(18));
    const keyId = overrides.keyId ?? this.keyId;
    const installationId = overrides.installationId ?? this.installationId!;
    const canonical = canonicalRequest({ method, path, installationId, keyId, timestamp, nonce, body: raw });
    const signature = this.sign(canonical, overrides.privateKey);
    return {
      ...(this.assert ? { "x-simtrace-app-assertion": this.assert(canonical) } : {}),
      ...this.auth(), "content-type": "application/json",
      "x-simtrace-installation": installationId, "x-simtrace-key-id": keyId, "x-simtrace-timestamp": timestamp, "x-simtrace-nonce": nonce, "x-simtrace-signature": signature,
    };
  }

  storageClaim() { return this.platform === "web" ? "web_crypto_non_extractable" : this.platform === "ios" ? "ios_secure_enclave" : "android_tee_keystore"; }
  pop(purpose: string, challenge: string, keyId = this.keyId, privateKey = this.key.privateKey) {
    return this.sign(proofOfPossessionPayload({ installationId: this.installationId!, purpose, challenge, keyId }), privateKey);
  }
}

import request from "supertest";

/** Runs the real client sequence: begin → register key (proof of possession) → start enrollment. */
export async function enrollInstallation(client: TestClient, input: Partial<{ appVersion: string; osVersion: string }> = {}) {
  const begin = await request(client.h.app).post("/api/enrollment/installations").set(client.auth())
    .send({ platform: client.platform, appVersion: input.appVersion ?? "2.4.0", osVersion: input.osVersion ?? "14", manufacturer: "TestMaker", model: "T1" });
  if (begin.status !== 201) throw new Error(`begin failed ${begin.status} ${JSON.stringify(begin.body)}`);
  client.installationId = begin.body.installation.installationId;
  const challenge = begin.body.challenge.challenge;
  const key = await request(client.h.app).post(`/api/enrollment/installations/${client.installationId}/key`).set(client.auth())
    .send({ publicKey: client.spki, storageClaim: client.storageClaim(), challenge, proofSignature: client.pop("installation_registration", challenge) });
  if (key.status !== 201) throw new Error(`key failed ${key.status} ${JSON.stringify(key.body)}`);
  const path = "/api/enrollment/consumer/start";
  const start = await request(client.h.app).post(path).set(client.signedHeaders("POST", path, {})).send({});
  if (start.status !== 201) throw new Error(`start failed ${start.status} ${JSON.stringify(start.body)}`);
  return start.body;
}

export async function signedPost(client: TestClient, path: string, body: unknown, overrides: Parameters<TestClient["signedHeaders"]>[3] = {}) {
  return request(client.h.app).post(path).set(client.signedHeaders("POST", path, body, overrides)).send(body as object);
}

export async function signedPut(client: TestClient, path: string, body: unknown) {
  return request(client.h.app).put(path).set(client.signedHeaders("PUT", path, body)).send(body as object);
}
