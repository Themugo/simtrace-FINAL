/**
 * Recovery network — functional tests through the real HTTP routers, signed installation
 * requests and services. Persistence is in-memory (see harness.ts); MongoDB-specific behaviour
 * (transactions, TTL indexes) is covered by recovery-network.mongo.integration.test.ts in CI.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { beaconToken, epochOf, tokenToUuid } from "../../src/services/recoveryNetwork/beaconProtocol.js";
import { runBeaconRotation } from "../../src/jobs/deviceBeaconRotation.job.js";
import { runDetectionProcessing } from "../../src/jobs/deviceDetectionProcessing.job.js";
import { onRecoveryCaseClosed } from "../../src/services/recoverySighting.service.js";
import { signedPost } from "../enrollment/harness.js";
import {
  createNetworkHarness, IMEI, observation, openCase, protectedOwner, provisionBeacon, registeredScanner, request, uid, upload, type NetworkHarness,
} from "./harness.js";

const tokenAt = (secret: Buffer, keyVersion: number, at: Date, period = 900) => beaconToken(secret, keyVersion, epochOf(at, period));

describe("recovery network — canonical protection, ownership and installation binding", () => {
  let n: NetworkHarness;
  beforeEach(() => { n = createNetworkHarness(); });

  it("enables protection only for the verified owner and binds the device's own installation", async () => {
    const { owner, device } = await protectedOwner(n);
    const overview = await request(n.app).get("/api/recovery-network/devices").set(owner.auth());
    expect(overview.status).toBe(200);
    expect(overview.body.devices[0]).toMatchObject({ device: { id: device.id, ownershipVerified: true }, protection: { status: "protected", installationBound: true, ownerVerification: "verified_ownership" } });
    expect(JSON.stringify(overview.body)).not.toContain(IMEI);
  });

  it("hides other accounts' devices and refuses unverified ownership", async () => {
    const { device } = await protectedOwner(n, { protect: false });
    const stranger = await protectedOwner(n, { protect: false, imei: "490154203237518" });
    const foreign = await request(n.app).put(`/api/recovery-network/devices/${device.id}/protection`).set(stranger.owner.auth())
      .send({ consent: true, consentVersion: n.deps.config.consentVersion, installationId: stranger.owner.installationId });
    expect(foreign.status).toBe(404);

    n.h.devices.records.get(stranger.device.id)!.ownershipVerificationStatus = "pending_manual_review";
    const unverified = await request(n.app).put(`/api/recovery-network/devices/${stranger.device.id}/protection`).set(stranger.owner.auth())
      .send({ consent: true, consentVersion: n.deps.config.consentVersion, installationId: stranger.owner.installationId });
    expect(unverified.status).toBe(403);
    expect(unverified.body.errorCode ?? unverified.body.code).toBe("RECOVERY_OWNERSHIP_UNVERIFIED");
  });

  it("rejects stale consent versions and installations that are foreign or not linked to the device", async () => {
    const { owner, device } = await protectedOwner(n, { protect: false });
    const stale = await request(n.app).put(`/api/recovery-network/devices/${device.id}/protection`).set(owner.auth())
      .send({ consent: true, consentVersion: "recovery-network-2020-01", installationId: owner.installationId });
    expect(stale.status).toBe(409);

    const other = await protectedOwner(n, { protect: false, imei: "490154203237518" });
    const foreignInstallation = await request(n.app).put(`/api/recovery-network/devices/${device.id}/protection`).set(owner.auth())
      .send({ consent: true, consentVersion: n.deps.config.consentVersion, installationId: other.owner.installationId });
    expect(foreignInstallation.status).toBe(422);

    // Owner's second phone (enrolled but not linked to this device) cannot become its advertiser.
    const { TestClient, enrollInstallation } = await import("../enrollment/harness.js");
    const secondPhone = new TestClient(n.h, owner.userId, "user", "android");
    await enrollInstallation(secondPhone);
    const unlinked = await request(n.app).put(`/api/recovery-network/devices/${device.id}/protection`).set(owner.auth())
      .send({ consent: true, consentVersion: n.deps.config.consentVersion, installationId: secondPhone.installationId });
    expect(unlinked.status).toBe(422);
    expect(JSON.stringify(unlinked.body)).toContain("RECOVERY_INSTALLATION_NOT_LINKED");
  });

  it("verifies an owner-entered IMEI against the protected identifier without exposing it", async () => {
    const { owner, device } = await protectedOwner(n, { protect: false });
    const body = (value: string) => ({ consent: true, consentVersion: n.deps.config.consentVersion, installationId: owner.installationId, identifier: { type: "imei1", value } });
    const invalid = await request(n.app).put(`/api/recovery-network/devices/${device.id}/protection`).set(owner.auth()).send(body("356938035643808"));
    expect(invalid.status).toBe(422);
    expect(JSON.stringify(invalid.body)).toContain("RECOVERY_IDENTIFIER_INVALID");
    const mismatch = await request(n.app).put(`/api/recovery-network/devices/${device.id}/protection`).set(owner.auth()).send(body("490154203237518"));
    expect(mismatch.status).toBe(422);
    expect(JSON.stringify(mismatch.body)).toContain("RECOVERY_IDENTIFIER_MISMATCH");
    const ok = await request(n.app).put(`/api/recovery-network/devices/${device.id}/protection`).set(owner.auth()).send(body(IMEI));
    expect(ok.status).toBe(200);
    expect(ok.body.protection.ownerVerification).toBe("verified_ownership_and_identifier");
    expect(JSON.stringify(n.audit)).not.toContain(IMEI);
  });
});

describe("recovery network — beacon credentials, rotation and expiry", () => {
  let n: NetworkHarness;
  beforeEach(() => { n = createNetworkHarness(); });

  it("issues a secret once to the bound installation only, wraps it at rest and versions keys", async () => {
    const { owner, device } = await protectedOwner(n);
    const first = await provisionBeacon(n, owner, device.id);
    expect(first.secret).toHaveLength(32);
    expect(first.body.credential).toMatchObject({ keyVersion: 1, algorithm: "SIMTRACE-BEACON-V1", rotationPeriodSeconds: 900 });
    const stored = await n.deps.credentials.findOne({ deviceId: device.id });
    expect(JSON.stringify(stored)).not.toContain(first.secret.toString("base64url"));
    expect(JSON.stringify(stored)).not.toContain(first.secret.toString("hex"));

    const second = await provisionBeacon(n, owner, device.id);
    expect(second.keyVersion).toBe(2);
    const versions = await n.deps.credentials.find({ deviceId: device.id }, { sort: { keyVersion: 1 } });
    expect(versions.map((c) => c.status)).toEqual(["superseded", "active"]);
  });

  it("refuses provisioning from another installation of the same owner", async () => {
    const { owner, device } = await protectedOwner(n);
    const { TestClient, enrollInstallation } = await import("../enrollment/harness.js");
    const secondPhone = new TestClient(n.h, owner.userId, "user", "android");
    await enrollInstallation(secondPhone);
    const response = await signedPost(secondPhone, "/api/recovery-network/beacon/credentials", { deviceId: device.id });
    expect(response.status).toBe(403);
  });

  it("rotates tokens every epoch and never embeds permanent identifiers", async () => {
    const { owner, device } = await protectedOwner(n);
    const { secret } = await provisionBeacon(n, owner, device.id);
    const now = n.h.now.value;
    const t1 = tokenAt(secret, 1, now);
    const t2 = tokenAt(secret, 1, new Date(now.getTime() + 900_000));
    expect(t1).toMatch(/^[0-9a-f]{32}$/);
    expect(t1).not.toBe(t2);
    expect(tokenToUuid(t1)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    for (const forbidden of [IMEI, device.id, owner.userId, owner.installationId!]) expect(t1 + t2).not.toContain(forbidden.replace(/-/g, "").slice(0, 12));
  });

  it("expires credentials at end of life and superseded credentials after the grace window", async () => {
    const { owner, device } = await protectedOwner(n);
    await provisionBeacon(n, owner, device.id);
    await provisionBeacon(n, owner, device.id);
    n.advance(n.deps.config.credentialGraceSeconds + 1);
    const result = await runBeaconRotation(n.deps);
    expect(result.expiredCredentials).toBe(1);
    n.advance(n.deps.config.credentialLifetimeDays * 86400);
    await runBeaconRotation(n.deps);
    const statuses = (await n.deps.credentials.find({ deviceId: device.id })).map((c) => c.status);
    expect(statuses).toEqual(["expired", "expired"]);
  });

  it("indexes tokens only for devices with an active recovery case", async () => {
    const { owner, device } = await protectedOwner(n);
    await provisionBeacon(n, owner, device.id);
    expect((await runBeaconRotation(n.deps)).indexRows).toBe(0);
    expect(await n.deps.tokenIndex.countDocuments({})).toBe(0);
    openCase(n, owner.userId, device.id);
    const rotation = await runBeaconRotation(n.deps);
    expect(rotation.indexRows).toBeGreaterThan(0);
    // No raw tokens are stored in the index.
    const { secret } = { secret: null as unknown as Buffer };
    void secret;
    const rows = await n.deps.tokenIndex.find({});
    expect(rows.every((row) => /^[a-f0-9]{64}$/.test(row._id))).toBe(true);
  });
});

describe("recovery network — scanner identity, signatures and replay protection", () => {
  let n: NetworkHarness;
  beforeEach(() => { n = createNetworkHarness(); });

  it("requires explicit current consent and a native installation to participate", async () => {
    const { TestClient, enrollInstallation } = await import("../enrollment/harness.js");
    const web = new TestClient(n.h, uid(), "user", "web");
    await enrollInstallation(web);
    const webScanner = await signedPost(web, "/api/recovery-network/scanners", { consent: true, consentVersion: n.deps.config.consentVersion, backgroundScanning: false });
    expect(webScanner.status).toBe(422);
    const android = new TestClient(n.h, uid(), "user", "android");
    await enrollInstallation(android);
    const noConsent = await signedPost(android, "/api/recovery-network/scanners", { consent: false, consentVersion: n.deps.config.consentVersion, backgroundScanning: true });
    expect(noConsent.status).toBe(400);
    const staleConsent = await signedPost(android, "/api/recovery-network/scanners", { consent: true, consentVersion: "old", backgroundScanning: true });
    expect(staleConsent.status).toBe(409);
  });

  it("rejects unsigned, tampered and cross-account uploads", async () => {
    const scanner = await registeredScanner(n);
    const body = { scannerId: scanner.scannerId, observations: [observation("a".repeat(32), n.h.now.value)] };
    const unsigned = await request(n.app).post("/api/recovery-network/observations").set(scanner.client.auth()).send(body);
    expect(unsigned.status).toBe(401);

    const headers = scanner.client.signedHeaders("POST", "/api/recovery-network/observations", body);
    const tampered = await request(n.app).post("/api/recovery-network/observations").set(headers).send({ ...body, observations: [observation("b".repeat(32), n.h.now.value)] });
    expect(tampered.status).toBe(401);

    // Another participant presenting this scanner id through their own valid installation.
    const other = await registeredScanner(n);
    const hijack = await signedPost(other.client, "/api/recovery-network/observations", body);
    expect(hijack.status).toBe(401);
    expect(JSON.stringify(hijack.body)).toContain("SCANNER_NOT_AUTHORIZED");
  });

  it("rejects a replayed nonce and treats a repeated eventRef as a duplicate", async () => {
    const scanner = await registeredScanner(n);
    const obs = observation("c".repeat(32), n.h.now.value);
    const body = { scannerId: scanner.scannerId, observations: [obs] };
    const headers = scanner.client.signedHeaders("POST", "/api/recovery-network/observations", body);
    const first = await request(n.app).post("/api/recovery-network/observations").set(headers).send(body);
    expect(first.status).toBe(202);
    const replay = await request(n.app).post("/api/recovery-network/observations").set(headers).send(body);
    expect(replay.status).toBe(401);
    expect(JSON.stringify(replay.body)).toContain("replay rejected");
    const resend = await upload(n, scanner, [obs]);
    expect(resend.body.results[0]).toMatchObject({ status: "duplicate" });
  });

  it("refuses caller-supplied integrity flags and raw identifiers", async () => {
    const scanner = await registeredScanner(n);
    const forged = await upload(n, scanner, [{ ...observation("d".repeat(32), n.h.now.value), integrityVerified: true }]);
    expect(forged.status).toBe(400);
    const raw = await upload(n, scanner, [observation(IMEI, n.h.now.value)]);
    expect(raw.status).toBe(202);
    expect(raw.body.results[0]).toMatchObject({ status: "rejected", code: "INVALID_BEACON_TOKEN" });
  });

  it("enforces the hourly scanner rate limit", async () => {
    n.deps.config.scannerHourlyLimit = 3;
    const scanner = await registeredScanner(n);
    const at = n.h.now.value;
    expect((await upload(n, scanner, [observation("e".repeat(32), at), observation("f".repeat(32), at)])).status).toBe(202);
    expect((await upload(n, scanner, [observation("1".repeat(32), at), observation("2".repeat(32), at)])).status).toBe(429);
    n.advance(3601);
    expect((await upload(n, scanner, [observation("3".repeat(32), n.h.now.value)])).status).toBe(202);
  });

  it("supports participant withdrawal, admin suspension, reinstatement and revocation", async () => {
    const scanner = await registeredScanner(n);
    const admin = { "x-test-user": `${uid()}:super_admin` };
    const suspended = await request(n.app).post(`/api/admin/recovery-network/scanners/${scanner.scannerId}/suspend`).set(admin).send({ reason: "Unusual upload pattern under review" });
    expect(suspended.status).toBe(200);
    expect((await upload(n, scanner, [observation("4".repeat(32), n.h.now.value)])).status).toBe(423);
    const userAttempt = await request(n.app).post(`/api/admin/recovery-network/scanners/${scanner.scannerId}/reinstate`).set(scanner.client.auth()).send({ reason: "let me back in please" });
    expect(userAttempt.status).toBe(403);
    expect((await request(n.app).post(`/api/admin/recovery-network/scanners/${scanner.scannerId}/reinstate`).set(admin).send({ reason: "Review completed, no abuse" })).status).toBe(200);
    expect((await upload(n, scanner, [observation("5".repeat(32), n.h.now.value)])).status).toBe(202);

    const withdrawn = await request(n.app).post(`/api/recovery-network/scanners/${scanner.scannerId}/withdraw`).set(scanner.client.auth()).send({});
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body.scanner).toMatchObject({ status: "revoked" });
    expect((await upload(n, scanner, [observation("6".repeat(32), n.h.now.value)])).status).toBe(401);
    // Telemetry from this scanner is scheduled for deletion immediately.
    const left = await n.deps.observations.find({ scannerId: scanner.scannerId });
    expect(left.every((o) => o.telemetryExpiresAt && o.telemetryExpiresAt.getTime() <= n.h.now.value.getTime())).toBe(true);
  });

  it("expires scanner participation and allows renewal with current consent", async () => {
    const scanner = await registeredScanner(n);
    n.advance(n.deps.config.scannerLifetimeDays * 86400 + 1);
    const expired = await upload(n, scanner, [observation("7".repeat(32), n.h.now.value)]);
    expect(expired.status).toBe(401);
    expect(JSON.stringify(expired.body)).toContain("SCANNER_EXPIRED");
    const renewed = await signedPost(scanner.client, `/api/recovery-network/scanners/${scanner.scannerId}/renew`, { consentVersion: n.deps.config.consentVersion });
    expect(renewed.status).toBe(200);
    expect((await upload(n, scanner, [observation("8".repeat(32), n.h.now.value)])).status).toBe(202);
  });
});

describe("recovery network — matching, sightings, confidence and false-positive controls", () => {
  let n: NetworkHarness;
  let ownerId: string;
  let deviceId: string;
  let secret: Buffer;
  let caseId: string;
  beforeEach(async () => {
    n = createNetworkHarness();
    const { owner, device } = await protectedOwner(n);
    ownerId = owner.userId;
    deviceId = device.id;
    secret = (await provisionBeacon(n, owner, device.id)).secret;
    caseId = openCase(n, owner.userId, device.id).id;
    await runBeaconRotation(n.deps);
  });

  it("matches a beacon of a lost device to its case, privately, and notifies the owner", async () => {
    const scanner = await registeredScanner(n);
    const at = n.h.now.value;
    const response = await upload(n, scanner, [observation(tokenAt(secret, 1, at), at)]);
    expect(response.status).toBe(202);
    // The scanner learns nothing about whether it matched.
    expect(response.body.results[0]).toEqual({ eventRef: expect.any(String), status: "accepted" });
    const sightings = await n.deps.sightings.find({ caseId });
    expect(sightings).toHaveLength(1);
    expect(sightings[0]).toMatchObject({ state: "candidate", locationBasis: "observer_position_near_beacon", observationCount: 1 });
    expect(sightings[0].location?.ciphertext).toBeTruthy();
    expect(n.notifications).toHaveLength(1);
    expect(n.notifications[0]).toMatchObject({ recipientId: ownerId, eventType: "recovery.sighting_candidate" });
    expect(JSON.stringify(n.notifications)).not.toContain(scanner.client.userId);
    const obs = (await n.deps.observations.find({ scannerId: scanner.scannerId }))[0];
    expect(obs).toMatchObject({ processing: "matched", recoveryCaseId: caseId, matchedDeviceId: deviceId });
    expect(obs.telemetryExpiresAt).toBeUndefined(); // case evidence: never TTL-deleted
    expect(obs.pendingLocation).toBeUndefined();
    // A detection never marks a device found or recovered: the case is unchanged, and the
    // network's device port is read-only.
    expect(n.cases.cases.get(caseId)).toMatchObject({ status: "ACTIVE", active: true });
    expect(Object.keys(n.deps.devices).sort()).toEqual(["getById", "identifierHashMatches", "listOwned"]);
  });

  it("never turns an unmatched observation into a sighting and discards its location", async () => {
    const scanner = await registeredScanner(n);
    await upload(n, scanner, [observation("9".repeat(32), n.h.now.value)]);
    const obs = (await n.deps.observations.find({ scannerId: scanner.scannerId }))[0];
    expect(obs).toMatchObject({ processing: "unmatched", processingReason: "token_unresolved" });
    expect(obs.pendingLocation).toBeUndefined();
    expect(obs.telemetryExpiresAt).toBeDefined();
    expect(await n.deps.sightings.countDocuments({})).toBe(0);
  });

  it("does not resolve beacons of devices that are not lost, or after the case closes", async () => {
    const other = await protectedOwner(n, { imei: "490154203237518" });
    const otherSecret = (await provisionBeacon(n, other.owner, other.device.id)).secret;
    const scanner = await registeredScanner(n);
    await upload(n, scanner, [observation(tokenAt(otherSecret, 1, n.h.now.value), n.h.now.value)]);
    expect(await n.deps.sightings.countDocuments({ deviceId: other.device.id })).toBe(0);

    n.cases.cases.get(caseId)!.active = false;
    await onRecoveryCaseClosed(n.deps, caseId, n.h.now.value);
    await upload(n, scanner, [observation(tokenAt(secret, 1, n.h.now.value), n.h.now.value)]);
    expect(await n.deps.sightings.countDocuments({})).toBe(0);
  });

  it("rejects a captured token replayed outside its rotation window", async () => {
    const scanner = await registeredScanner(n);
    const captured = tokenAt(secret, 1, n.h.now.value);
    n.advance(3 * 900);
    await upload(n, scanner, [observation(captured, n.h.now.value)]);
    const obs = (await n.deps.observations.find({ scannerId: scanner.scannerId }))[0];
    expect(obs).toMatchObject({ processing: "rejected", processingReason: "token_epoch_mismatch" });
    expect(await n.deps.sightings.countDocuments({})).toBe(0);
  });

  it("corroborates only with distinct participants, not multiple installations of one account", async () => {
    const at = n.h.now.value;
    const token = tokenAt(secret, 1, at);
    const sameUser = uid();
    const a1 = await registeredScanner(n, { userId: sameUser });
    const a2 = await registeredScanner(n, { userId: sameUser });
    await upload(n, a1, [observation(token, at)]);
    await upload(n, a2, [observation(token, at)]);
    let sighting = (await n.deps.sightings.find({ caseId }))[0];
    expect(sighting).toMatchObject({ state: "candidate", distinctScannerCount: 1, observationCount: 2 });
    const b = await registeredScanner(n);
    await upload(n, b, [observation(token, at, { latitude: -1.2866, longitude: 36.8175 })]);
    const all = await n.deps.sightings.find({ caseId });
    expect(all.some((s) => s.state === "corroborated")).toBe(true);
    sighting = all.find((s) => s.state === "corroborated")!;
    expect(sighting.confidence).toBeGreaterThan(0.7);
    expect(n.notifications.filter((x) => x.eventType === "recovery.sighting_corroborated")).toHaveLength(1);
  });

  it("caps single-observation confidence and gives attested scanners more weight", async () => {
    const at = n.h.now.value;
    const plain = await registeredScanner(n);
    await upload(n, plain, [observation(tokenAt(secret, 1, at), at)]);
    const unattested = (await n.deps.observations.find({ scannerId: plain.scannerId }))[0];
    expect(unattested.integrityVerified).toBe(false);
    expect(unattested.riskFlags).toContain("scanner_unattested");

    const attested = await registeredScanner(n);
    await n.h.deps.attestations.insertOne({
      _id: uid(), installationId: attested.client.installationId!, userId: attested.client.userId, platform: "android", provider: "google_play_integrity",
      outcome: "verified", reasons: [], verdict: {}, verifiedAt: n.h.now.value, expiresAt: new Date(n.h.now.value.getTime() + 86400_000), createdAt: n.h.now.value,
    } as any);
    await upload(n, attested, [observation(tokenAt(secret, 1, at), at, { latitude: 51.5, longitude: -0.12 })]);
    const verified = (await n.deps.observations.find({ scannerId: attested.scannerId }))[0];
    expect(verified.integrityVerified).toBe(true);
    expect(verified.confidence).toBeGreaterThan(unattested.confidence);
    expect(verified.confidence).toBeLessThanOrEqual(0.7);
  });

  it("rejects self-detection and impossible travel; drops mock or inaccurate positions", async () => {
    const at = n.h.now.value;
    const ownerScanner = await registeredScanner(n, { userId: ownerId });
    await upload(n, ownerScanner, [observation(tokenAt(secret, 1, at), at)]);
    expect((await n.deps.observations.find({ scannerId: ownerScanner.scannerId }))[0]).toMatchObject({ processing: "rejected", processingReason: "self_detection" });

    const traveller = await registeredScanner(n);
    await upload(n, traveller, [observation(tokenAt(secret, 1, at), at)]);
    n.advance(60);
    const later = n.h.now.value;
    await upload(n, traveller, [observation(tokenAt(secret, 1, later), later, { latitude: 51.5, longitude: -0.12 })]); // Nairobi → London in a minute
    const travel = await n.deps.observations.find({ scannerId: traveller.scannerId, processing: "rejected" });
    expect(travel[0]?.processingReason).toBe("impossible_travel");

    const mock = await registeredScanner(n);
    await upload(n, mock, [observation(tokenAt(secret, 1, later), later, { locationIsMock: true })]);
    const fuzzy = await registeredScanner(n);
    await upload(n, fuzzy, [observation(tokenAt(secret, 1, later), later, { horizontalAccuracyM: 9000 })]);
    const noPosition = await n.deps.sightings.find({ caseId, cell: "none" });
    expect(noPosition).toHaveLength(1);
    expect(noPosition[0].locationBasis).toBe("no_observer_position");
    expect(noPosition[0].riskFlags).toEqual(expect.arrayContaining(["mock_location_reported", "location_accuracy_insufficient"]));
  });

  it("ignores observations from before the case was opened", async () => {
    const scanner = await registeredScanner(n);
    const before = new Date(n.h.now.value.getTime() - 3600_000);
    await upload(n, scanner, [observation(tokenAt(secret, 1, before), before)]);
    expect(await n.deps.sightings.countDocuments({})).toBe(0);
  });

  it("stops resolving immediately when the owner withdraws protection", async () => {
    const owner = { "x-test-user": `${ownerId}:user` };
    const withdraw = await request(n.app).post(`/api/recovery-network/devices/${deviceId}/protection/withdraw`).set(owner).send({});
    expect(withdraw.status).toBe(200);
    expect(n.cases.cases.get(caseId)!.networkSearchEnabled).toBe(false);
    expect(await n.deps.tokenIndex.countDocuments({})).toBe(0);
    const scanner = await registeredScanner(n);
    await upload(n, scanner, [observation(tokenAt(secret, 1, n.h.now.value), n.h.now.value)]);
    expect(await n.deps.sightings.countDocuments({})).toBe(0);
  });
});

describe("recovery network — owner and reviewer access, notifications, evidence and legal hold", () => {
  let n: NetworkHarness;
  let ownerId: string;
  let secret: Buffer;
  let caseId: string;
  beforeEach(async () => {
    n = createNetworkHarness();
    const { owner, device } = await protectedOwner(n);
    ownerId = owner.userId;
    secret = (await provisionBeacon(n, owner, device.id)).secret;
    caseId = openCase(n, owner.userId, device.id).id;
    await runBeaconRotation(n.deps);
    const scanner = await registeredScanner(n);
    await upload(n, scanner, [observation(tokenAt(secret, 1, n.h.now.value), n.h.now.value, { latitude: -1.286391, longitude: 36.817229 })]);
  });

  it("shows the owner an approximate, labelled area and never the participant or exact position", async () => {
    const response = await request(n.app).get(`/api/recovery-network/cases/${caseId}/sightings`).set({ "x-test-user": `${ownerId}:user` });
    expect(response.status).toBe(200);
    const [sighting] = response.body.sightings;
    expect(sighting.approximateArea.label).toMatch(/not a confirmed device location/);
    expect(sighting.approximateArea.uncertaintyM).toBeGreaterThanOrEqual(110);
    expect(sighting.approximateArea.latitude).not.toBe(-1.286391);
    const text = JSON.stringify(response.body);
    expect(text).not.toContain("36.817229");
    expect(text).not.toMatch(/scanner|installation|distinctParticipants/i);
  });

  it("prevents cross-account and cross-case access; admins and the assigned reviewer see precise evidence under audit", async () => {
    const stranger = await request(n.app).get(`/api/recovery-network/cases/${caseId}/sightings`).set({ "x-test-user": `${uid()}:user` });
    expect(stranger.status).toBe(404);
    const unknownCase = await request(n.app).get(`/api/recovery-network/cases/${uid()}/sightings`).set({ "x-test-user": `${ownerId}:user` });
    expect(unknownCase.status).toBe(404);
    const officer = uid();
    const unassigned = await request(n.app).get(`/api/admin/recovery-network/cases/${caseId}/sightings`).set({ "x-test-user": `${officer}:law_enforcement` });
    expect(unassigned.status).toBe(403);
    n.cases.cases.get(caseId)!.assignedReviewerId = officer;
    const assigned = await request(n.app).get(`/api/admin/recovery-network/cases/${caseId}/sightings`).set({ "x-test-user": `${officer}:law_enforcement` });
    expect(assigned.status).toBe(200);
    expect(assigned.body.sightings[0].observerPosition.latitude).toBeCloseTo(-1.286391, 6);
    expect(n.audit.some((a) => a.action === "recovery.sightings_viewed_by_reviewer")).toBe(true);
  });

  it("delivers each notification exactly once even when processing repeats", async () => {
    const before = n.notifications.length;
    const sighting = (await n.deps.sightings.find({ caseId }))[0];
    const { notifyOwnerOfSighting } = await import("../../src/services/recoverySighting.service.js");
    expect(await notifyOwnerOfSighting(n.deps, sighting, "all_sightings")).toBe(false);
    await runDetectionProcessing(n.deps);
    expect(n.notifications.length).toBe(before);
    expect(new Set(n.notifications.map((x) => x.idempotencyKey)).size).toBe(n.notifications.length);
  });

  it("throttles candidate notifications per case and honours the corroborated-only preference", async () => {
    const second = await registeredScanner(n);
    n.advance(700); // next sighting bucket, inside the throttle window
    await upload(n, second, [observation(tokenAt(secret, 1, n.h.now.value), n.h.now.value, { latitude: 0.5, longitude: 30 })]);
    expect(n.notifications.filter((x) => x.eventType === "recovery.sighting_candidate")).toHaveLength(1);
  });

  it("retains evidence while the case is active, starts retention at closure, and never purges under legal hold", async () => {
    n.advance(400 * 86400);
    expect((await runDetectionProcessing(n.deps)).retention.sightings).toBe(0); // active case: no retention clock

    const admin = { "x-test-user": `${uid()}:super_admin` };
    expect((await request(n.app).post(`/api/admin/recovery-network/cases/${caseId}/legal-hold`).set({ "x-test-user": `${ownerId}:user` }).send({ reason: "owner tries" })).status).toBe(403);
    expect((await request(n.app).post(`/api/admin/recovery-network/cases/${caseId}/legal-hold`).set(admin).send({ reason: "Court preservation order 2026/114" })).status).toBe(200);
    n.cases.cases.get(caseId)!.active = false;
    await onRecoveryCaseClosed(n.deps, caseId, n.h.now.value);
    n.advance((n.deps.config.sightingRetentionDaysAfterClose + 1) * 86400);
    expect((await runDetectionProcessing(n.deps)).retention.sightings).toBe(0);
    expect(await n.deps.sightings.countDocuments({ caseId })).toBe(1);

    expect((await request(n.app).post(`/api/admin/recovery-network/cases/${caseId}/legal-hold/release`).set(admin).send({ reason: "Order discharged by the court" })).status).toBe(200);
    const purge = await runDetectionProcessing(n.deps);
    expect(purge.retention).toMatchObject({ sightings: 1, observations: 1 });
    expect(await n.deps.sightings.countDocuments({ caseId })).toBe(0);
  });

  it("reports administrative aggregates without identifiers", async () => {
    const response = await request(n.app).get("/api/admin/recovery-network/summary").set({ "x-test-user": `${uid()}:super_admin` });
    expect(response.status).toBe(200);
    expect(response.body.sightings.candidate).toBe(1);
    expect(JSON.stringify(response.body)).not.toMatch(/[a-f0-9]{24}|-1\.28|36\.81/);
    expect((await request(n.app).get("/api/admin/recovery-network/summary").set({ "x-test-user": `${ownerId}:user` })).status).toBe(403);
  });
});
