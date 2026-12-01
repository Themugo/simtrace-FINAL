/** E6 — Risk engine classification, false-positive safeguards, resolution and platform oversight. */
import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { raiseRiskSignal, RISK_RULES } from "../../src/services/enrollment/risk.js";
import { evaluateLevel } from "../../src/services/enrollment/levels.js";
import { matches, MemoryCollection, DuplicateKeyError } from "../../src/services/enrollment/store.js";
import { createHarness, enrollInstallation, signedPost, TestClient, uid, type Harness } from "./harness.js";

describe("E6 risk classification rules", () => {
  it("network/IP changes are informational and never enforce", () => {
    expect(RISK_RULES.network_context_change).toMatchObject({ category: "informational", score: 0 });
  });
  it("only high-confidence signals are critical (automatic revocation)", () => {
    for (const rule of Object.values(RISK_RULES)) if (rule.category === "critical") expect(rule.confidence).toBe("high");
  });
  it("has no permission-denial signal type", () => {
    expect(Object.keys(RISK_RULES).some((type) => /permission/.test(type))).toBe(false);
  });
  it("no rule claims proof of cloning", () => {
    for (const rule of Object.values(RISK_RULES)) expect(rule.response).not.toMatch(/\bis cloned\b|proven clone/i);
  });
});

describe("E6 risk engine behaviour", () => {
  let h: Harness;
  let client: TestClient;
  beforeEach(async () => { h = createHarness(); client = new TestClient(h, uid()); await enrollInstallation(client); });

  it("records informational network changes without restrictions or notifications", async () => {
    const { event } = await raiseRiskSignal(h.deps, { type: "network_context_change", evidenceSource: "backend_observed_ip", explanation: "IP address changed", userId: client.userId, installationId: client.installationId });
    expect(event.enforcementApplied).toEqual([]);
    const installation = await h.deps.installations.findOne({ _id: client.installationId });
    expect(installation!.restrictions).toMatchObject({ sensitiveActionsBlocked: false, stepUpRequired: false });
    expect(installation!.status).toBe("active");
    expect(h.notifications).toHaveLength(0);
  });

  it("de-duplicates repeated signals within a day", async () => {
    const signal = { type: "conflicting_identifier_evidence" as const, evidenceSource: "t", explanation: "x", userId: client.userId, installationId: client.installationId, dedupeOn: "same" };
    const first = await raiseRiskSignal(h.deps, signal);
    const second = await raiseRiskSignal(h.deps, signal);
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(await h.deps.riskEvents.countDocuments({})).toBe(1);
  });

  it("every event carries provenance, confidence, recommended response and an audit reference", async () => {
    const { event } = await raiseRiskSignal(h.deps, { type: "attestation_invalid", evidenceSource: "google_play_integrity", explanation: "verdict failed", userId: client.userId, installationId: client.installationId });
    expect(event).toMatchObject({ evidenceSource: "google_play_integrity", confidence: "medium", resolutionState: "open" });
    expect(h.auditLog.some((entry) => entry.id === event.auditRef)).toBe(true);
    expect(h.notifications).toHaveLength(1);
  });

  it("owners may acknowledge but not resolve; reviewers resolve and restrictions lift only when nothing high remains", async () => {
    const a = await raiseRiskSignal(h.deps, { type: "attestation_invalid", evidenceSource: "t", explanation: "x", userId: client.userId, installationId: client.installationId });
    const b = await raiseRiskSignal(h.deps, { type: "repeated_signature_failures", evidenceSource: "t", explanation: "y", userId: client.userId, installationId: client.installationId });
    const ack = await request(h.app).post(`/api/enrollment/security/events/${a.event._id}/acknowledge`).set(client.auth()).send({ note: "I see it" });
    expect(ack.status).toBe(200);
    expect(ack.body.resolutionState).toBe("acknowledged");
    const otherUser = new TestClient(h, uid());
    expect((await request(h.app).post(`/api/enrollment/security/events/${a.event._id}/acknowledge`).set(otherUser.auth()).send({ note: "not mine" })).status).toBe(404);
    const admin = { "x-test-user": `${uid()}:super_admin` };
    expect((await request(h.app).post(`/api/admin/enrollment/security-events/${a.event._id}/resolve`).set(client.auth()).send({ resolution: "resolved_benign", note: "self-clear" })).status).toBe(403);
    await request(h.app).post(`/api/admin/enrollment/security-events/${a.event._id}/resolve`).set(admin).send({ resolution: "resolved_benign", note: "Transient Play outage" });
    expect((await h.deps.installations.findOne({ _id: client.installationId }))!.restrictions.sensitiveActionsBlocked).toBe(true);
    await request(h.app).post(`/api/admin/enrollment/security-events/${b.event._id}/resolve`).set(admin).send({ resolution: "dismissed", note: "User mistyped device clock" });
    expect((await h.deps.installations.findOne({ _id: client.installationId }))!.restrictions).toMatchObject({ sensitiveActionsBlocked: false, stepUpRequired: false });
    const again = await request(h.app).post(`/api/admin/enrollment/security-events/${b.event._id}/resolve`).set(admin).send({ resolution: "dismissed", note: "again" });
    expect(again.status).toBe(409);
  });

  it("open high-severity events cap the computed level at L1", () => {
    const result = evaluateLevel({
      track: "consumer", accountAuthenticated: true, installation: { status: "active", hasActiveKey: true, platform: "android" }, enrollmentRecorded: true, deviceLinked: true,
      integrity: { supported: true, configured: true, latestOutcome: "verified", fresh: true }, identity: { capturedWithProvenance: 1, authoritative: 0, conflicts: 0 }, openHighOrCriticalRisk: 1,
    });
    expect(result).toMatchObject({ level: "L1", cappedBy: "open_security_event" });
  });

  it("levels are cumulative: identity evidence without integrity does not reach L3", () => {
    const result = evaluateLevel({
      track: "consumer", accountAuthenticated: true, installation: { status: "active", hasActiveKey: true, platform: "web" }, enrollmentRecorded: true, deviceLinked: true,
      integrity: { supported: false, configured: false, latestOutcome: null, fresh: false }, identity: { capturedWithProvenance: 2, authoritative: 0, conflicts: 0 }, openHighOrCriticalRisk: 0,
    });
    expect(result.level).toBe("L1");
  });

  it("consumer track never exceeds L3", () => {
    const result = evaluateLevel({
      track: "consumer", accountAuthenticated: true, installation: { status: "active", hasActiveKey: true, platform: "android" }, enrollmentRecorded: true, deviceLinked: true,
      integrity: { supported: true, configured: true, latestOutcome: "verified", fresh: true }, identity: { capturedWithProvenance: 1, authoritative: 1, conflicts: 0 }, openHighOrCriticalRisk: 0,
      enterprise: { organizationVerified: true, administratorAuthorized: true, channelApproved: true, managementEvidenceValid: true, assignmentActive: true, policyRecorded: true, compliance: "compliant" },
    });
    expect(result.level).toBe("L3");
  });
});

describe("E6 platform oversight", () => {
  it("is admin-only and returns aggregates without raw or masked identifiers", async () => {
    const h = createHarness();
    const client = new TestClient(h, uid());
    await enrollInstallation(client);
    await signedPost(client, "/api/enrollment/consumer/identifiers", { identifierType: "imei1", value: "356938035643809", captureMethod: "manual_entry", idempotencyKey: "ov-0001-xyz" });
    expect((await request(h.app).get("/api/admin/enrollment/overview").set(client.auth())).status).toBe(403);
    const overview = await request(h.app).get("/api/admin/enrollment/overview").set({ "x-test-user": `${uid()}:super_admin` });
    expect(overview.status).toBe(200);
    expect(overview.body.levels.L1).toBe(1);
    expect(overview.body.integrations).toMatchObject({ googlePlayIntegrity: "awaiting_credentials", appleAppAttest: "awaiting_credentials", enterpriseManagementProviders: "not_configured", authoritativeImeiVerification: "not_configured" });
    expect(JSON.stringify(overview.body)).not.toMatch(/3809|356938/);
  });
});

describe("Persistence port semantics (memory store parity with MongoDB)", () => {
  it("supports the operators used by the domain", () => {
    const doc = { a: 1, b: { c: "x" }, list: [{ k: "1" }, { k: "2" }], d: new Date("2026-01-01") };
    expect(matches(doc, { "b.c": "x", a: { $in: [1, 2] } })).toBe(true);
    expect(matches(doc, { "list.k": "2" })).toBe(true);
    expect(matches(doc, { missing: null, a: { $ne: 3 } })).toBe(true);
    expect(matches(doc, { d: { $gt: new Date("2025-01-01") } })).toBe(true);
    expect(matches({ list: [] }, { "list.k": { $exists: true } })).toBe(false);
    expect(matches(doc, { $or: [{ a: 9 }, { "b.c": "x" }] })).toBe(true);
  });
  it("enforces multikey unique indexes with partial filters", async () => {
    const collection = new MemoryCollection<any>("t", [{ name: "k", fields: ["keys.id"], partialFilter: { "keys.id": { $exists: true } } }]);
    await collection.insertOne({ _id: "1", keys: [] });
    await collection.insertOne({ _id: "2", keys: [] });
    await collection.insertOne({ _id: "3", keys: [{ id: "a" }, { id: "b" }] });
    await expect(collection.insertOne({ _id: "4", keys: [{ id: "b" }] })).rejects.toBeInstanceOf(DuplicateKeyError);
  });
});
