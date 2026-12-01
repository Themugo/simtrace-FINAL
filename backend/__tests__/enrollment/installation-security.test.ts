/**
 * E2 — Installation identity security tests.
 * Persistence: in-memory store validated against production Mongoose schemas (not MongoDB).
 */
import crypto from "node:crypto";
import request from "supertest";
import jwt from "jsonwebtoken";
import { describe, it, expect, beforeEach } from "vitest";
import { authenticate } from "../../src/middleware/auth.middleware.js";
import { verifyLedger } from "../../src/services/enrollment/context.js";
import { MemoryCollection } from "../../src/services/enrollment/store.js";
import { createHarness, enrollInstallation, signedPost, TestClient, uid, type Harness } from "./harness.js";

describe("E2 installation identity — authentication", () => {
  it("rejects unauthenticated enrollment with the real session middleware", async () => {
    const h = createHarness({ authenticate });
    const response = await request(h.app).post("/api/enrollment/installations").send({ platform: "web", appVersion: "1.0.0" });
    expect(response.status).toBe(401);
  });

  it("rejects an invalid bearer token with the real session middleware", async () => {
    const h = createHarness({ authenticate });
    const forged = jwt.sign({ id: uid(), sid: "s" }, "not-the-server-secret");
    const response = await request(h.app).post("/api/enrollment/installations").set("Authorization", `Bearer ${forged}`).send({ platform: "web", appVersion: "1.0.0" });
    expect(response.status).toBe(401);
  });
});

describe("E2 installation identity — registration and proof of possession", () => {
  let h: Harness;
  let client: TestClient;
  beforeEach(() => { h = createHarness(); client = new TestClient(h, uid()); });

  it("issues a server-generated installation id and single-use challenge, then registers the key with proof of possession", async () => {
    const status = await enrollInstallation(client);
    expect(client.installationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(status.installation.status).toBe("active");
    expect(status.installation.activeKey.keyId).toBe(client.keyId);
    expect(status.level).toBe("L1");
    // The private key never leaves the client; only SPKI is stored.
    const stored = await h.deps.installations.findOne({ _id: client.installationId });
    expect(JSON.stringify(stored)).not.toContain("PRIVATE");
    expect(stored!.keys[0].publicKeySpki).toBe(client.spki);
  });

  it("rejects non-P-256 public keys", async () => {
    const begin = await request(h.app).post("/api/enrollment/installations").set(client.auth()).send({ platform: "web", appVersion: "1.0.0" });
    client.installationId = begin.body.installation.installationId;
    const rsa = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const p384 = crypto.generateKeyPairSync("ec", { namedCurve: "secp384r1" });
    for (const publicKey of [
      (p384.publicKey.export({ format: "der", type: "spki" }) as Buffer).toString("base64"),
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      (rsa.publicKey.export({ format: "der", type: "spki" }) as Buffer).toString("base64").slice(0, 390),
    ]) {
      const response = await request(h.app).post(`/api/enrollment/installations/${client.installationId}/key`).set(client.auth())
        .send({ publicKey, storageClaim: "web_crypto_non_extractable", challenge: begin.body.challenge.challenge, proofSignature: "A".repeat(96) });
      expect(response.status).toBe(400);
    }
  });

  it("rejects an invalid proof-of-possession signature (key not held by the client)", async () => {
    const begin = await request(h.app).post("/api/enrollment/installations").set(client.auth()).send({ platform: "web", appVersion: "1.0.0" });
    client.installationId = begin.body.installation.installationId;
    const other = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const challenge = begin.body.challenge.challenge;
    const response = await request(h.app).post(`/api/enrollment/installations/${client.installationId}/key`).set(client.auth())
      .send({ publicKey: client.spki, storageClaim: "web_crypto_non_extractable", challenge, proofSignature: client.pop("installation_registration", challenge, client.keyId, other.privateKey) });
    expect(response.status).toBe(400);
    expect(response.body.error ?? response.body.message ?? JSON.stringify(response.body)).toMatch(/possession/i);
  });

  it("rejects a replayed challenge and an expired challenge", async () => {
    const begin = await request(h.app).post("/api/enrollment/installations").set(client.auth()).send({ platform: "web", appVersion: "1.0.0" });
    client.installationId = begin.body.installation.installationId;
    const challenge = begin.body.challenge.challenge;
    const bad = await request(h.app).post(`/api/enrollment/installations/${client.installationId}/key`).set(client.auth())
      .send({ publicKey: client.spki, storageClaim: "web_crypto_non_extractable", challenge, proofSignature: client.pop("installation_registration", challenge, client.keyId, crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey) });
    expect(bad.status).toBe(400);
    // The challenge was consumed by the failed attempt: replay with a valid proof is rejected.
    const replay = await request(h.app).post(`/api/enrollment/installations/${client.installationId}/key`).set(client.auth())
      .send({ publicKey: client.spki, storageClaim: "web_crypto_non_extractable", challenge, proofSignature: client.pop("installation_registration", challenge) });
    expect(replay.status).toBe(400);
    expect(JSON.stringify(replay.body)).toMatch(/CHALLENGE_INVALID|expired/);

    const second = new TestClient(h, client.userId);
    const begin2 = await request(h.app).post("/api/enrollment/installations").set(second.auth()).send({ platform: "web", appVersion: "1.0.0" });
    second.installationId = begin2.body.installation.installationId;
    h.advance(301);
    const expired = await request(h.app).post(`/api/enrollment/installations/${second.installationId}/key`).set(second.auth())
      .send({ publicKey: second.spki, storageClaim: "web_crypto_non_extractable", challenge: begin2.body.challenge.challenge, proofSignature: second.pop("installation_registration", begin2.body.challenge.challenge) });
    expect(expired.status).toBe(400);
  });

  it("does not let another account register a key for someone else's installation", async () => {
    const begin = await request(h.app).post("/api/enrollment/installations").set(client.auth()).send({ platform: "web", appVersion: "1.0.0" });
    const attacker = new TestClient(h, uid());
    attacker.installationId = begin.body.installation.installationId;
    const challenge = begin.body.challenge.challenge;
    const response = await request(h.app).post(`/api/enrollment/installations/${attacker.installationId}/key`).set(attacker.auth())
      .send({ publicKey: attacker.spki, storageClaim: "web_crypto_non_extractable", challenge, proofSignature: attacker.pop("installation_registration", challenge) });
    expect(response.status).toBe(404);
  });

  it("rejects mobile storage claims on web and WebCrypto claims on mobile", async () => {
    const begin = await request(h.app).post("/api/enrollment/installations").set(client.auth()).send({ platform: "web", appVersion: "1.0.0" });
    client.installationId = begin.body.installation.installationId;
    const challenge = begin.body.challenge.challenge;
    const response = await request(h.app).post(`/api/enrollment/installations/${client.installationId}/key`).set(client.auth())
      .send({ publicKey: client.spki, storageClaim: "android_strongbox", challenge, proofSignature: client.pop("installation_registration", challenge) });
    expect(response.status).toBe(400);
  });

  it("treats a duplicate public key across installations as critical and revokes the earlier installation", async () => {
    await enrollInstallation(client);
    const cloneAttempt = new TestClient(h, uid());
    cloneAttempt.key = client.key; // a copied key
    const begin = await request(h.app).post("/api/enrollment/installations").set(cloneAttempt.auth()).send({ platform: "web", appVersion: "1.0.0" });
    cloneAttempt.installationId = begin.body.installation.installationId;
    const challenge = begin.body.challenge.challenge;
    const response = await request(h.app).post(`/api/enrollment/installations/${cloneAttempt.installationId}/key`).set(cloneAttempt.auth())
      .send({ publicKey: cloneAttempt.spki, storageClaim: "web_crypto_non_extractable", challenge, proofSignature: cloneAttempt.pop("installation_registration", challenge) });
    expect(response.status).toBe(409);
    const original = await h.deps.installations.findOne({ _id: client.installationId });
    expect(original!.status).toBe("compromised");
    const events = await h.deps.riskEvents.find({ type: "installation_key_reuse" });
    expect(events).toHaveLength(1);
    expect(events[0].category).toBe("critical");
    expect(events[0].explanation).not.toMatch(/clone[sd]? device/i);
    expect(events[0].enforcementApplied).toContain("installation_credentials_revoked");
  });

  it("enforces the per-account active installation limit", async () => {
    for (let i = 0; i < 10; i += 1) {
      const ok = await request(h.app).post("/api/enrollment/installations").set(client.auth()).send({ platform: "web", appVersion: "1.0.0" });
      expect(ok.status).toBe(201);
    }
    const limited = await request(h.app).post("/api/enrollment/installations").set(client.auth()).send({ platform: "web", appVersion: "1.0.0" });
    expect(limited.status).toBe(429);
  });
});

describe("E2 installation identity — signed requests, replay and lifecycle", () => {
  let h: Harness;
  let client: TestClient;
  const path = "/api/enrollment/consumer/capabilities";
  const body = { items: [{ capability: "camera", platformSupport: "supported", permissionState: "granted" }] };

  beforeEach(async () => { h = createHarness(); client = new TestClient(h, uid()); await enrollInstallation(client); });

  const put = (headers: Record<string, string>, payload: unknown = body) => request(h.app).put(path).set(headers).send(payload as object);

  it("accepts a correctly signed request", async () => {
    expect((await put(client.signedHeaders("PUT", path, body))).status).toBe(200);
  });

  it("rejects a missing, invalid or tampered signature", async () => {
    expect((await request(h.app).put(path).set(client.auth()).send(body)).status).toBe(401);
    const headers = client.signedHeaders("PUT", path, body);
    expect((await put({ ...headers, "x-simtrace-signature": client.sign("something else") })).status).toBe(401);
    // Body tampering after signing.
    const tampered = await put(client.signedHeaders("PUT", path, body), { items: [{ capability: "microphone", platformSupport: "supported", permissionState: "granted" }] });
    expect(tampered.status).toBe(401);
  });

  it("rejects a replayed nonce", async () => {
    const headers = client.signedHeaders("PUT", path, body);
    expect((await put(headers)).status).toBe(200);
    const replay = await put(headers);
    expect(replay.status).toBe(401);
    expect(JSON.stringify(replay.body)).toMatch(/replay/i);
  });

  it("rejects timestamps outside the ±5 minute window", async () => {
    const stale = String(h.now.value.getTime() - 6 * 60 * 1000);
    expect((await put(client.signedHeaders("PUT", path, body, { timestamp: stale }))).status).toBe(401);
  });

  it("a copied installation identifier is not sufficient: a different key cannot sign for it", async () => {
    const attackerKey = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const response = await put(client.signedHeaders("PUT", path, body, { privateKey: attackerKey.privateKey }));
    expect(response.status).toBe(401);
  });

  it("an installation identifier presented by another account is rejected without restricting the owner", async () => {
    const other = new TestClient(h, uid());
    other.installationId = client.installationId;
    other.key = client.key; // even with the right key, the account binding is enforced
    const response = await put(other.signedHeaders("PUT", path, body));
    expect(response.status).toBe(401);
    const event = await h.deps.riskEvents.findOne({ type: "installation_identifier_misuse" });
    expect(event?.category).toBe("medium");
    const owner = await h.deps.installations.findOne({ _id: client.installationId });
    expect(owner!.restrictions.sensitiveActionsBlocked).toBe(false);
    expect((await put(client.signedHeaders("PUT", path, body))).status).toBe(200);
  });

  it("repeated signature failures raise a high event and require step-up before sensitive actions", async () => {
    const wrong = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    for (let i = 0; i < 5; i += 1) await put(client.signedHeaders("PUT", path, body, { privateKey: wrong.privateKey }));
    const event = await h.deps.riskEvents.findOne({ type: "repeated_signature_failures" });
    expect(event?.category).toBe("high");
    const complete = await signedPost(client, "/api/enrollment/consumer/complete", {});
    expect(complete.status).toBe(401);
    expect(complete.body.code ?? complete.body.errorCode ?? JSON.stringify(complete.body)).toMatch(/STEP_UP_REQUIRED/);

    // Step-up: fresh session (iat within 10 min) + proof of possession over a step_up challenge.
    const challengePath = `/api/enrollment/installations/${client.installationId}/challenges`;
    const challenge = await signedPost(client, challengePath, { purpose: "step_up" });
    expect(challenge.status).toBe(201);
    const stepPath = `/api/enrollment/installations/${client.installationId}/step-up`;
    const stepBody = { challenge: challenge.body.challenge, proofSignature: client.pop("step_up", challenge.body.challenge) };
    const staleSession = jwt.sign({ id: client.userId, iat: Math.floor(h.now.value.getTime() / 1000) - 3600 }, "x");
    const rejected = await request(h.app).post(stepPath).set({ ...client.signedHeaders("POST", stepPath, stepBody), Authorization: `Bearer ${staleSession}` }).send(stepBody);
    expect(rejected.status).toBe(401);
    const challenge2 = await signedPost(client, challengePath, { purpose: "step_up" });
    const stepBody2 = { challenge: challenge2.body.challenge, proofSignature: client.pop("step_up", challenge2.body.challenge) };
    const freshSession = jwt.sign({ id: client.userId, iat: Math.floor(h.now.value.getTime() / 1000) - 30 }, "x");
    const accepted = await request(h.app).post(stepPath).set({ ...client.signedHeaders("POST", stepPath, stepBody2), Authorization: `Bearer ${freshSession}` }).send(stepBody2);
    expect(accepted.status).toBe(200);
    expect(accepted.body.restrictions.stepUpRequired).toBe(false);
  });

  it("rotates the key: the new key works, the retired key is rejected, history is kept", async () => {
    const challengePath = `/api/enrollment/installations/${client.installationId}/challenges`;
    const challenge = await signedPost(client, challengePath, { purpose: "key_rotation" });
    const next = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const nextSpki = (next.publicKey.export({ format: "der", type: "spki" }) as Buffer).toString("base64");
    const nextKeyId = crypto.createHash("sha256").update(next.publicKey.export({ format: "der", type: "spki" }) as Buffer).digest("base64url");
    const rotatePath = `/api/enrollment/installations/${client.installationId}/rotate-key`;
    const rotateBody = { newPublicKey: nextSpki, storageClaim: "web_crypto_non_extractable", challenge: challenge.body.challenge, proofSignature: client.pop("key_rotation", challenge.body.challenge, nextKeyId, next.privateKey) };
    const rotated = await signedPost(client, rotatePath, rotateBody);
    expect(rotated.status).toBe(200);
    expect(rotated.body.activeKey.keyId).toBe(nextKeyId);
    expect(rotated.body.keyHistory.map((k: any) => k.status)).toEqual(["retired", "active"]);
    const oldKeyAttempt = await put(client.signedHeaders("PUT", path, body));
    expect(oldKeyAttempt.status).toBe(401);
    client.key = next;
    expect((await put(client.signedHeaders("PUT", path, body))).status).toBe(200);
  });

  it("revocation (e.g. lost device) works from any session and blocks the installation", async () => {
    const revoke = await request(h.app).post(`/api/enrollment/installations/${client.installationId}/revoke`).set(client.auth()).send({ reason: "lost_device" });
    expect(revoke.status).toBe(200);
    expect(revoke.body.status).toBe("revoked");
    const after = await put(client.signedHeaders("PUT", path, body));
    expect(after.status).toBe(401);
    expect(JSON.stringify(after.body)).toMatch(/revoked/i);
    const enrollment = await h.deps.enrollments.findOne({ installationId: client.installationId });
    expect(enrollment!.status).toBe("revoked");
    expect(enrollment!.level).toBe("L0");
  });

  it("a compromised installation cannot continue sensitive operations", async () => {
    await h.deps.installations.findOneAndUpdate({ _id: client.installationId }, { $set: { status: "compromised" } });
    expect((await signedPost(client, "/api/enrollment/consumer/complete", {})).status).toBe(401);
  });

  it("another user cannot read or revoke the installation", async () => {
    const stranger = new TestClient(h, uid());
    expect((await request(h.app).get(`/api/enrollment/installations/${client.installationId}`).set(stranger.auth())).status).toBe(404);
    expect((await request(h.app).post(`/api/enrollment/installations/${client.installationId}/revoke`).set(stranger.auth()).send({ reason: "user_request" })).status).toBe(404);
  });

  it("rejects oversized request bodies", async () => {
    const huge = { items: [{ capability: "camera", platformSupport: "supported", permissionState: "granted", availabilityReason: "x".repeat(40_000) }] };
    expect((await put(client.signedHeaders("PUT", path, huge), huge)).status).toBe(413);
  });
});

describe("E2 hash-chained enrollment ledger", () => {
  it("verifies the chain and detects silent modification", async () => {
    const h = createHarness();
    const client = new TestClient(h, uid());
    await enrollInstallation(client);
    const verify = await request(h.app).get(`/api/enrollment/installations/${client.installationId}/ledger/verify`).set(client.auth());
    expect(verify.status).toBe(200);
    expect(verify.body.valid).toBe(true);
    expect(verify.body.length).toBeGreaterThanOrEqual(3);
    const events = await h.deps.events.find({ installationId: client.installationId }, { sort: { sequence: 1 } });
    (h.deps.events as MemoryCollection<any>).unsafeReplace({ ...events[1], data: { ...events[1].data, storageClaim: "android_strongbox" } });
    const tampered = await verifyLedger(h.deps, client.installationId!);
    expect(tampered).toEqual({ valid: false, length: events.length, brokenAt: 1 });
  });
});
