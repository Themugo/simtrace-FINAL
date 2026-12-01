/**
 * E3 — Consumer enrollment: identifiers with provenance, capabilities and permissions,
 * completion and status. Persistence: in-memory store validated against Mongoose schemas.
 */
import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { createHarness, enrollInstallation, signedPost, signedPut, TestClient, uid, type Harness } from "./harness.js";

const IMEI = "356938035643809";
const IMEI_2 = "490154203237518";

describe("E3 consumer enrollment — identifiers", () => {
  let h: Harness;
  let client: TestClient;
  beforeEach(async () => { h = createHarness(); client = new TestClient(h, uid()); await enrollInstallation(client); });
  const capture = (body: Record<string, unknown>) => signedPost(client, "/api/enrollment/consumer/identifiers", { identifierType: "imei1", captureMethod: "manual_entry", idempotencyKey: `k-${Math.random().toString(36).slice(2, 12)}`, ...body });

  it("captures a valid IMEI as user-supplied, never as authoritative, and creates the canonical device", async () => {
    const response = await capture({ value: IMEI, make: "Samsung", model: "A55" });
    expect(response.status).toBe(201);
    expect(response.body.notice).toBe("Format validated — authoritative network verification unavailable.");
    expect(response.body.observation).toMatchObject({ provenanceAuthority: "user_supplied", authoritativeVerification: "unavailable", validation: "valid", maskedValue: "•••••••••••3809" });
    expect(h.devices.records.size).toBe(1);
    const [device] = [...h.devices.records.values()];
    expect(device.ownerId).toBe(client.userId);
    expect(device.status).toBe("pending_verification");
    expect(response.body.status.device.deviceId).toBe(device.id);
    // Web cannot attest, so the level stays L1 and says why.
    expect(response.body.status.level).toBe("L1");
    expect(response.body.status.outstanding.find((r: any) => r.key === "integrity_verified").detail).toMatch(/web/);
  });

  it("never exposes the raw IMEI in responses, audit metadata or the event ledger", async () => {
    const response = await capture({ value: IMEI });
    expect(JSON.stringify(response.body)).not.toContain(IMEI);
    expect(JSON.stringify(h.auditLog)).not.toContain(IMEI);
    expect(JSON.stringify(await h.deps.events.find({}))).not.toContain(IMEI);
    expect(JSON.stringify(await h.deps.identifierObservations.find({}))).not.toContain(IMEI);
  });

  it.each([
    ["too short", "35693803564380", "IDENTIFIER_FORMAT_INVALID"],
    ["16 digits", "3569380356438091", "IDENTIFIER_FORMAT_INVALID"],
    ["Luhn failure", "356938035643808", "IDENTIFIER_CHECKSUM_INVALID"],
    ["letters", "35693803564380A", "IDENTIFIER_FORMAT_INVALID"],
  ])("rejects an invalid IMEI (%s)", async (_label, value, code) => {
    const response = await capture({ value });
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain(code);
  });

  it("refuses claims that a consumer app read the IMEI from the operating system", async () => {
    const response = await capture({ value: IMEI, captureMethod: "os_api_reported" });
    expect(response.status).toBe(422);
  });

  it("is idempotent for retried captures", async () => {
    const first = await capture({ value: IMEI, idempotencyKey: "retry-key-0001" });
    const second = await capture({ value: IMEI, idempotencyKey: "retry-key-0001" });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(await h.deps.identifierObservations.countDocuments({})).toBe(1);
  });

  it("an IMEI registered to another account is a conflict: generic message, medium event, no linking, identity not corroborated", async () => {
    h.devices.seed(IMEI, uid());
    const response = await capture({ value: IMEI });
    expect(response.status).toBe(201);
    expect(response.body.observation.verificationStatus).toBe("conflict");
    expect(response.body.notice).toMatch(/ownership claim/);
    expect(JSON.stringify(response.body)).not.toMatch(/owner(Id)?["']?:\s*["'][a-f0-9]{24}/);
    expect(response.body.status.device).toBeNull();
    const event = await h.deps.riskEvents.findOne({ installationId: client.installationId });
    expect(event?.category).toBe("medium");
    expect(event?.explanation).toMatch(/not proof of cloning/);
  });

  it("links automatically when the IMEI matches a device the user already owns", async () => {
    const owned = h.devices.seed(IMEI, client.userId);
    const response = await capture({ value: IMEI });
    expect(response.body.observation.verificationStatus).toBe("matched");
    expect(response.body.status.device.deviceId).toBe(owned.id);
  });

  it("a second IMEI that belongs to a different record is flagged as conflicting evidence", async () => {
    await capture({ value: IMEI });
    h.devices.seed(IMEI_2, uid());
    const response = await capture({ value: IMEI_2, identifierType: "imei2" });
    expect(response.body.observation.verificationStatus).toBe("conflict");
    expect(response.body.status.outstanding.map((r: any) => r.key)).toContain("identity_consistent");
  });

  it("linking an existing device requires ownership", async () => {
    const foreign = h.devices.seed(IMEI, uid());
    expect((await signedPost(client, "/api/enrollment/consumer/link-device", { deviceId: foreign.id })).status).toBe(404);
    const mine = h.devices.seed(IMEI_2, client.userId);
    const ok = await signedPost(client, "/api/enrollment/consumer/link-device", { deviceId: mine.id });
    expect(ok.status).toBe(200);
    expect(ok.body.device.deviceId).toBe(mine.id);
  });
});

describe("E3 consumer enrollment — capabilities and permissions", () => {
  let h: Harness;
  let client: TestClient;
  beforeEach(async () => { h = createHarness(); client = new TestClient(h, uid(), "user", "android"); await enrollInstallation(client); });
  const report = (items: unknown[]) => signedPut(client, "/api/enrollment/consumer/capabilities", { items });

  it("optional permission denial (including microphone) does not prevent enrollment and is not a risk signal", async () => {
    const response = await report([
      { capability: "microphone", platformSupport: "supported", permissionState: "denied" },
      { capability: "location_foreground", platformSupport: "supported", permissionState: "denied" },
      { capability: "bluetooth", platformSupport: "supported", permissionState: "denied" },
    ]);
    expect(response.status).toBe(200);
    const complete = await signedPost(client, "/api/enrollment/consumer/complete", {});
    expect(complete.status).toBe(200);
    expect(complete.body.enrollment.status).toBe("completed");
    expect(await h.deps.riskEvents.countDocuments({})).toBe(0);
  });

  it("background location requires foreground location and explicit consent", async () => {
    expect((await report([{ capability: "location_background", platformSupport: "supported", permissionState: "granted" }])).status).toBe(400);
    const ok = await report([
      { capability: "location_foreground", platformSupport: "supported", permissionState: "granted", consentState: "given" },
      { capability: "location_background", platformSupport: "supported", permissionState: "granted", consentState: "given" },
    ]);
    expect(ok.status).toBe(200);
  });

  it("clamps capabilities the platform does not offer to unsupported", async () => {
    const response = await report([{ capability: "local_network", platformSupport: "supported", permissionState: "granted" }]);
    expect(response.body[0]).toMatchObject({ platformSupport: "unsupported", permissionState: "not_requested" });
  });

  it("records permission history and supports consent withdrawal", async () => {
    await report([{ capability: "camera", platformSupport: "supported", permissionState: "granted" }]);
    await report([{ capability: "camera", platformSupport: "supported", permissionState: "revoked" }]);
    const withdraw = await request(h.app).post("/api/enrollment/capabilities/camera/withdraw").set(client.auth()).send({ installationId: client.installationId });
    expect(withdraw.status).toBe(200);
    expect(withdraw.body.consentState).toBe("withdrawn");
    const history = await h.deps.permissionHistory.find({ installationId: client.installationId }, { sort: { occurredAt: 1 } });
    expect(history.map((entry) => [entry.toState, entry.toConsent, entry.source])).toEqual([
      ["granted", "given", "client_report"], ["revoked", "given", "client_report"], ["revoked", "withdrawn", "user_withdrawal"],
    ]);
    const status = await request(h.app).get(`/api/enrollment/installations/${client.installationId}`).set(client.auth());
    expect(status.body.capabilities[0]).toMatchObject({ capability: "camera", permissionState: "revoked", consentState: "withdrawn" });
  });

  it("another user cannot change capability consent for this installation", async () => {
    await report([{ capability: "location_foreground", platformSupport: "supported", permissionState: "granted" }]);
    const stranger = new TestClient(h, uid());
    expect((await request(h.app).post("/api/enrollment/capabilities/location_foreground/withdraw").set(stranger.auth()).send({ installationId: client.installationId })).status).toBe(404);
  });
});

describe("E3 consumer enrollment — status integrity", () => {
  it("never accepts a client-supplied level or user id", async () => {
    const h = createHarness();
    const client = new TestClient(h, uid());
    await enrollInstallation(client);
    const tampered = await signedPost(client, "/api/enrollment/consumer/complete", { level: "L4", userId: uid() });
    expect(tampered.status).toBe(400);
    const begin = await request(h.app).post("/api/enrollment/installations").set(client.auth()).send({ platform: "web", appVersion: "1.0.0", userId: uid() });
    expect(begin.status).toBe(400);
  });

  it("reports outstanding requirements and only claims protections the evidence supports", async () => {
    const h = createHarness();
    const client = new TestClient(h, uid());
    const status = await enrollInstallation(client);
    expect(status.level).toBe("L1");
    expect(status.outstanding.map((r: any) => r.key)).toEqual(expect.arrayContaining(["integrity_verified", "device_linked", "identifier_provenance"]));
    const integrityGated = status.protection.find((p: any) => p.feature === "integrity_gated_actions");
    expect(integrityGated.available).toBe(false);
    expect(JSON.stringify(status)).not.toMatch(/fully protected/i);
  });

  it("an account cannot read another account's enrollment status", async () => {
    const h = createHarness();
    const client = new TestClient(h, uid());
    await enrollInstallation(client);
    expect((await request(h.app).get(`/api/enrollment/installations/${client.installationId}`).set({ "x-test-user": `${uid()}:user` })).status).toBe(404);
  });
});
