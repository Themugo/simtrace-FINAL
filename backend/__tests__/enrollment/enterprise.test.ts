/**
 * E5 — Enterprise-managed enrollment. Management evidence comes from a MOCKED provider
 * webhook signed with a test HMAC secret (no live MDM/EMM). Persistence: in-memory store.
 */
import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { signManagementWebhook } from "../../src/services/enrollment/enterprise.js";
import { createHarness, enrollInstallation, signedPost, TestClient, uid, type Harness } from "./harness.js";
import { mockedPlayIntegrity } from "./fixtures.js";

const IMEI = "356938035643809";
const IMEI_B = "490154203237518";
const SECRET = "mdm-provider-test-secret-0123456789abcdef";

function setup() {
  const pi = mockedPlayIntegrity();
  const h = createHarness({ playIntegrity: pi.verifier, managementSecrets: { acme_emm: SECRET } });
  const orgA = h.orgs.addOrg(true);
  const orgB = h.orgs.addOrg(true);
  const unverified = h.orgs.addOrg(false);
  const adminA = uid(); const adminB = uid(); const employee = uid(); const employee2 = uid(); const plainMember = uid();
  h.orgs.addMember(orgA, adminA, "institution_admin");
  h.orgs.addMember(orgB, adminB, "security_admin");
  h.orgs.addMember(unverified, adminA, "owner");
  h.orgs.addMember(orgA, employee, "viewer");
  h.orgs.addMember(orgA, employee2, "viewer");
  h.orgs.addMember(orgA, plainMember, "viewer");
  return { pi, h, orgA, orgB, unverified, adminA, adminB, employee, employee2, plainMember };
}

const as = (userId: string) => ({ "x-test-user": `${userId}:user` });
const policy = { requireIntegrity: true, minAppVersion: "2.0.0", minOsVersion: { android: "12" }, allowedChannels: ["android_enterprise_fully_managed", "android_enterprise_work_profile"] };

async function webhook(h: Harness, body: Record<string, unknown>, opts: { provider?: string; secret?: string; ts?: number } = {}) {
  const raw = Buffer.from(JSON.stringify(body));
  const ts = String(opts.ts ?? h.now.value.getTime());
  return request(h.app).post(`/api/enterprise/management-evidence/${opts.provider ?? "acme_emm"}`)
    .set({ "content-type": "application/json", "x-simtrace-mdm-timestamp": ts, "x-simtrace-mdm-signature": signManagementWebhook(opts.secret ?? SECRET, ts, raw) })
    .send(raw.toString());
}

describe("E5 enterprise authorisation and tenancy", () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => { s = setup(); });

  it("an unverified organisation cannot enroll devices", async () => {
    const res = await request(s.h.app).put(`/api/enterprise/organizations/${s.unverified}/policy`).set(as(s.adminA)).send(policy);
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).toContain("ORGANIZATION_NOT_VERIFIED");
  });

  it("lists only the caller's organisations with their device-management capability", async () => {
    const list = await request(s.h.app).get("/api/enterprise/organizations").set(as(s.adminA));
    expect(list.body.map((o: any) => o.id).sort()).toEqual([s.orgA, s.unverified].sort());
    expect(list.body.find((o: any) => o.id === s.unverified)).toMatchObject({ verified: false, canManageDevices: true });
    const member = await request(s.h.app).get("/api/enterprise/organizations").set(as(s.plainMember));
    expect(member.body).toEqual([expect.objectContaining({ id: s.orgA, canManageDevices: false })]);
  });

  it("non-members get 404 and members without an admin role get 403", async () => {
    expect((await request(s.h.app).get(`/api/enterprise/organizations/${s.orgA}/devices`).set(as(uid()))).status).toBe(404);
    expect((await request(s.h.app).put(`/api/enterprise/organizations/${s.orgA}/policy`).set(as(s.plainMember)).send(policy)).status).toBe(403);
  });

  it("requires a policy and an approved channel; validates channel against ownership declaration", async () => {
    const enroll = (body: Record<string, unknown>) => request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/devices`).set(as(s.adminA))
      .send({ imei: IMEI, ownershipDeclaration: "organization_owned", managementChannel: "android_enterprise_fully_managed", assignedUserId: s.employee, idempotencyKey: "ent-key-0001", ...body });
    expect((await enroll({})).status).toBe(409); // no policy yet
    await request(s.h.app).put(`/api/enterprise/organizations/${s.orgA}/policy`).set(as(s.adminA)).send(policy);
    expect((await enroll({ managementChannel: "apple_ade_supervised" })).status).toBe(403);
    expect((await enroll({ managementChannel: "android_enterprise_work_profile" })).status).toBe(400); // work profile ≠ org-owned
    expect((await enroll({ assignedUserId: uid() })).status).toBe(400); // assignee not a member
  });

  it("enforces tenant isolation between organisations", async () => {
    await request(s.h.app).put(`/api/enterprise/organizations/${s.orgA}/policy`).set(as(s.adminA)).send(policy);
    const created = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/devices`).set(as(s.adminA))
      .send({ imei: IMEI, ownershipDeclaration: "organization_owned", managementChannel: "android_enterprise_fully_managed", assignedUserId: s.employee, idempotencyKey: "ent-key-0002" });
    expect(created.status).toBe(201);
    const id = created.body.assignmentId;
    expect((await request(s.h.app).get(`/api/enterprise/organizations/${s.orgB}/devices`).set(as(s.adminB))).body.devices).toHaveLength(0);
    expect((await request(s.h.app).post(`/api/enterprise/organizations/${s.orgB}/assignments/${id}/lifecycle`).set(as(s.adminB)).send({ action: "decommission" })).status).toBe(404);
    expect((await request(s.h.app).get(`/api/enterprise/organizations/${s.orgB}/assignments/${id}/compliance`).set(as(s.adminB))).status).toBe(404);
    // orgB admin cannot act on orgA even by naming orgA.
    expect((await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/assignments/${id}/lifecycle`).set(as(s.adminB)).send({ action: "decommission" })).status).toBe(404);
    // Another organisation cannot claim a device currently managed elsewhere.
    await request(s.h.app).put(`/api/enterprise/organizations/${s.orgB}/policy`).set(as(s.adminB)).send(policy);
    const stolen = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgB}/devices`).set(as(s.adminB))
      .send({ imei: IMEI, ownershipDeclaration: "organization_owned", managementChannel: "android_enterprise_fully_managed", idempotencyKey: "ent-key-0003" });
    expect(stolen.status).toBe(409);
  });
});

describe("E5 ownership versus management authority", () => {
  let s: ReturnType<typeof setup>;
  beforeEach(async () => { s = setup(); await request(s.h.app).put(`/api/enterprise/organizations/${s.orgA}/policy`).set(as(s.adminA)).send(policy); });

  it("organisation-declared devices have no personal owner; the organisation never becomes the personal owner", async () => {
    const res = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/devices`).set(as(s.adminA))
      .send({ imei: IMEI, ownershipDeclaration: "organization_owned", managementChannel: "android_enterprise_fully_managed", assignedUserId: s.employee, idempotencyKey: "own-0001" });
    expect(res.status).toBe(201);
    expect(s.h.devices.records.get(res.body.deviceId)!.ownerId).toBeNull();
    expect(res.body.ownershipDeclaration).toBe("organization_owned");
  });

  it("a personally owned device cannot be declared organisation-owned", async () => {
    s.h.devices.seed(IMEI, s.employee);
    const res = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/devices`).set(as(s.adminA))
      .send({ imei: IMEI, ownershipDeclaration: "organization_owned", managementChannel: "android_enterprise_fully_managed", idempotencyKey: "own-0002" });
    expect(res.status).toBe(409);
    expect(JSON.stringify(res.body)).not.toContain(s.employee);
    expect(await s.h.deps.riskEvents.findOne({ organizationId: s.orgA })).toBeTruthy();
  });

  it("BYOD (work profile): personal ownership is preserved through enrollment and management revocation", async () => {
    const owned = s.h.devices.seed(IMEI_B, s.employee);
    const res = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/devices`).set(as(s.adminA))
      .send({ imei: IMEI_B, ownershipDeclaration: "employee_owned", managementChannel: "android_enterprise_work_profile", assignedUserId: s.employee, idempotencyKey: "byod-0001" });
    expect(res.status).toBe(201);
    expect(res.body.deviceId).toBe(owned.id);
    // The employee's own consumer enrollment is untouched by enterprise lifecycle.
    const client = new TestClient(s.h, s.employee, "user", "android");
    await enrollInstallation(client);
    await signedPost(client, `/api/enrollment/enterprise/assignments/${res.body.assignmentId}/accept`, {});
    const revoke = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/assignments/${res.body.assignmentId}/lifecycle`).set(as(s.adminA)).send({ action: "revoke_management", note: "Employee left" });
    expect(revoke.status).toBe(200);
    expect(revoke.body.status).toBe("management_revoked");
    expect(s.h.devices.records.get(owned.id)!.ownerId).toBe(s.employee);
    const consumer = await s.h.deps.enrollments.findOne({ installationId: client.installationId, track: "consumer" });
    const enterprise = await s.h.deps.enrollments.findOne({ installationId: client.installationId, track: "enterprise" });
    expect(consumer!.status).not.toBe("revoked");
    expect(enterprise!.status).toBe("revoked");
    expect((await s.h.deps.installations.findOne({ _id: client.installationId }))!.status).toBe("active");
    // BYOD devices cannot be reassigned to someone else.
    const byod2 = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/devices`).set(as(s.adminA))
      .send({ imei: IMEI_B, ownershipDeclaration: "employee_owned", managementChannel: "android_enterprise_work_profile", assignedUserId: s.employee, idempotencyKey: "byod-0002" });
    expect((await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/assignments/${byod2.body.assignmentId}/reassign`).set(as(s.adminA)).send({ toUserId: s.employee2 })).status).toBe(409);
  });

  it("BYOD enrollment of a device owned by someone other than the assignee is refused", async () => {
    s.h.devices.seed(IMEI_B, uid());
    const res = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/devices`).set(as(s.adminA))
      .send({ imei: IMEI_B, ownershipDeclaration: "employee_owned", managementChannel: "android_enterprise_work_profile", assignedUserId: s.employee, idempotencyKey: "byod-0003" });
    expect(res.status).toBe(409);
  });
});

describe("E5 management evidence, L4 and lifecycle", () => {
  let s: ReturnType<typeof setup>;
  let assignmentId: string;
  let client: TestClient;
  beforeEach(async () => {
    s = setup();
    await request(s.h.app).put(`/api/enterprise/organizations/${s.orgA}/policy`).set(as(s.adminA)).send(policy);
    const res = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/devices`).set(as(s.adminA))
      .send({ imei: IMEI, ownershipDeclaration: "organization_owned", managementChannel: "android_enterprise_fully_managed", assignedUserId: s.employee, idempotencyKey: "life-0001", make: "Google", model: "Pixel 9" });
    assignmentId = res.body.assignmentId;
    client = new TestClient(s.h, s.employee, "user", "android");
    await enrollInstallation(client, { appVersion: "2.4.0", osVersion: "14" });
  });

  async function attest() {
    const challenge = await signedPost(client, `/api/enrollment/installations/${client.installationId}/challenges`, { purpose: "attestation" });
    const token = s.pi.issue(s.pi.goodPayload(challenge.body.binding.requestHash, s.h.now.value));
    return signedPost(client, "/api/enrollment/consumer/attestation", { challenge: challenge.body.challenge, integrityToken: token });
  }
  const evidence = (overrides: Record<string, unknown> = {}) => webhook(s.h, {
    eventId: `evt-${Math.random().toString(36).slice(2, 10)}`, organizationId: s.orgA, assignmentId, channel: "android_enterprise_fully_managed",
    managed: true, complianceState: "compliant", observedAt: s.h.now.value.toISOString(), externalDeviceRef: "emm-device-778", ...overrides,
  });

  it("rejects unsigned, mis-signed, stale and unconfigured-provider evidence", async () => {
    expect((await webhook(s.h, { eventId: "evt-000001" }, { secret: "wrong-secret-wrong-secret-wrong-secret" })).status).toBe(401);
    expect((await webhook(s.h, { eventId: "evt-000002" }, { ts: s.h.now.value.getTime() - 10 * 60_000 })).status).toBe(401);
    expect((await webhook(s.h, { eventId: "evt-000003" }, { provider: "unknown_emm" })).status).toBe(503);
    expect((await request(s.h.app).post("/api/enterprise/management-evidence/acme_emm").send({ eventId: "evt-000004" })).status).toBe(401);
  });

  it("reaches L4 only with signed evidence, verified integrity, accepted assignment and compliance", async () => {
    const accept = await signedPost(client, `/api/enrollment/enterprise/assignments/${assignmentId}/accept`, {});
    expect(accept.status).toBe(200);
    // Administrator declaration is recorded but does not satisfy L4.
    const declaration = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/assignments/${assignmentId}/declaration`).set(as(s.adminA)).send({ managed: true, complianceState: "compliant" });
    expect(declaration.body.satisfiesL4).toBe(false);
    expect((await attest()).body.outcome).toBe("verified");
    let enterprise = await s.h.deps.enrollments.findOne({ installationId: client.installationId, track: "enterprise" });
    const { recomputeLevel } = await import("../../src/services/enrollment/enrollment.service.js");
    expect((await recomputeLevel(s.h.deps, enterprise!._id, "test")).result.level).toBe("L3");
    const ingest = await evidence();
    expect(ingest.status).toBe(202);
    expect((await evidence({ eventId: "evt-dup-01" })).status).toBe(202);
    const duplicate = await evidence({ eventId: "evt-dup-01" });
    expect(duplicate.body.duplicate).toBe(true);
    enterprise = await s.h.deps.enrollments.findOne({ installationId: client.installationId, track: "enterprise" });
    expect(enterprise!.level).toBe("L4");
    const dashboard = await request(s.h.app).get(`/api/enterprise/organizations/${s.orgA}/devices`).set(as(s.adminA));
    expect(dashboard.body.summary).toMatchObject({ l4: 1, compliant: 1 });
    expect(JSON.stringify(dashboard.body)).not.toContain(IMEI);
    expect(JSON.stringify(dashboard.body)).not.toContain("emm-device-778");

    // Management removal → high event, non-compliant, L4 lost.
    s.h.advance(60);
    await evidence({ managed: false, complianceState: "non_compliant", observedAt: s.h.now.value.toISOString() });
    const event = await s.h.deps.riskEvents.findOne({ type: "enterprise_management_removed" });
    expect(event?.category).toBe("high");
    enterprise = await s.h.deps.enrollments.findOne({ installationId: client.installationId, track: "enterprise" });
    expect(enterprise!.level).not.toBe("L4");
    const compliance = await request(s.h.app).get(`/api/enterprise/organizations/${s.orgA}/assignments/${assignmentId}/compliance`).set(as(s.adminA));
    expect(compliance.body.state).toBe("non_compliant");
  });

  it("policy versions and app/OS minimums feed compliance; time-boxed exceptions are honoured", async () => {
    await signedPost(client, `/api/enrollment/enterprise/assignments/${assignmentId}/accept`, {});
    await attest();
    await evidence();
    await request(s.h.app).put(`/api/enterprise/organizations/${s.orgA}/policy`).set(as(s.adminA)).send({ ...policy, minAppVersion: "3.0.0" });
    let compliance = await request(s.h.app).get(`/api/enterprise/organizations/${s.orgA}/assignments/${assignmentId}/compliance`).set(as(s.adminA));
    expect(compliance.body.state).toBe("non_compliant");
    expect(compliance.body.policyVersion).toBe(2);
    const assignment = await s.h.deps.assignments.findOne({ _id: assignmentId });
    const longException = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/policy/exceptions`).set(as(s.adminA))
      .send({ deviceId: assignment!.deviceId, rule: "app_version", reason: "Rollout of 3.0 pending for this cohort", expiresAt: new Date(s.h.now.value.getTime() + 200 * 86400_000).toISOString() });
    expect(longException.status).toBe(400);
    await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/policy/exceptions`).set(as(s.adminA))
      .send({ deviceId: assignment!.deviceId, rule: "app_version", reason: "Rollout of 3.0 pending for this cohort", expiresAt: new Date(s.h.now.value.getTime() + 7 * 86400_000).toISOString() });
    compliance = await request(s.h.app).get(`/api/enterprise/organizations/${s.orgA}/assignments/${assignmentId}/compliance`).set(as(s.adminA));
    expect(compliance.body.state).toBe("compliant");
    expect(compliance.body.checks.find((c: any) => c.rule === "app_version").viaException).toBe(true);
  });

  it("preserves assignment history through reassign, return, lost and decommission; rejects invalid transitions", async () => {
    const lifecycle = (action: string) => request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/assignments/${assignmentId}/lifecycle`).set(as(s.adminA)).send({ action });
    // Unauthorised reassignment: non-admin and non-member targets.
    expect((await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/assignments/${assignmentId}/reassign`).set(as(s.plainMember)).send({ toUserId: s.employee2 })).status).toBe(403);
    expect((await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/assignments/${assignmentId}/reassign`).set(as(s.adminA)).send({ toUserId: uid() })).status).toBe(400);
    await signedPost(client, `/api/enrollment/enterprise/assignments/${assignmentId}/accept`, {});
    const reassigned = await request(s.h.app).post(`/api/enterprise/organizations/${s.orgA}/assignments/${assignmentId}/reassign`).set(as(s.adminA)).send({ toUserId: s.employee2, note: "Handover" });
    expect(reassigned.status).toBe(200);
    expect((await s.h.deps.enrollments.findOne({ installationId: client.installationId, track: "enterprise" }))!.status).toBe("revoked");
    // The previous assignee can no longer accept.
    expect((await signedPost(client, `/api/enrollment/enterprise/assignments/${assignmentId}/accept`, {})).status).toBe(404);
    expect((await lifecycle("mark_found")).status).toBe(409);
    expect((await lifecycle("mark_lost")).status).toBe(200);
    expect((await lifecycle("mark_found")).status).toBe(200);
    expect((await lifecycle("decommission")).status).toBe(200);
    expect((await lifecycle("return")).status).toBe(404); // no longer current
    const record = await s.h.deps.assignments.findOne({ _id: assignmentId });
    expect(record!.isCurrent).toBe(false);
    expect(record!.history.map((entry) => entry.action)).toEqual(["enrolled", "assignee_accepted", "reassigned", "mark_lost", "mark_found", "decommission"]);
    expect(s.h.notifications.some((n: any) => n.type === "enterprise_device_status")).toBe(true);
  });

  it("only the assigned user can accept, from the correct platform", async () => {
    const other = new TestClient(s.h, s.employee2, "user", "android");
    await enrollInstallation(other);
    expect((await signedPost(other, `/api/enrollment/enterprise/assignments/${assignmentId}/accept`, {})).status).toBe(404);
    const ios = new TestClient(s.h, s.employee, "user", "ios");
    await enrollInstallation(ios);
    expect((await signedPost(ios, `/api/enrollment/enterprise/assignments/${assignmentId}/accept`, {})).status).toBe(422);
  });
});
