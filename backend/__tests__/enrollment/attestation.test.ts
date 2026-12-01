/**
 * E4 — Platform attestation tests.
 * MOCKED: Google endpoints (fake fetch) and Apple PKI (synthetic OpenSSL CA). These verify
 * SIMTRACE's server-side verification logic, not live Google/Apple trust.
 */
import request from "supertest";
import { describe, it, expect, beforeAll } from "vitest";
import { evaluatePlayIntegrityPayload, playIntegrityRequestHash } from "../../src/services/enrollment/attestation/playIntegrity.js";
import { AppleAppAttestVerifier, appAttestClientDataHash } from "../../src/services/enrollment/attestation/appAttest.js";
import { decodeCbor, encodeCbor, CborError } from "../../src/services/enrollment/attestation/cbor.js";
import { createHarness, enrollInstallation, signedPost, TestClient, uid } from "./harness.js";
import { AA_BUNDLE, AA_TEAM, buildAttestation, mockedPlayIntegrity, PI_CERT_HEX, PI_PACKAGE, syntheticPki, type SyntheticPki } from "./fixtures.js";

const piConfig = { packageName: PI_PACKAGE, allowedCertificateSha256: [PI_CERT_HEX], requireLicensed: false, maxTokenAgeSeconds: 300 };

describe("E4 Play Integrity verdict evaluation (pure)", () => {
  const now = new Date("2026-12-01T09:00:00Z");
  const hash = playIntegrityRequestHash("inst", "challenge");
  const pi = mockedPlayIntegrity();
  it("accepts a fresh, bound, recognised verdict", () => {
    expect(evaluatePlayIntegrityPayload(pi.goodPayload(hash, now), { expectedRequestHash: hash, now }, piConfig).outcome).toBe("verified");
  });
  it.each([
    ["wrong package", { requestDetails: { requestPackageName: "evil.app", requestHash: hash, timestampMillis: String(now.getTime()) } }, "request_package_mismatch"],
    ["request hash for another challenge", { requestDetails: { requestPackageName: PI_PACKAGE, requestHash: playIntegrityRequestHash("inst", "other"), timestampMillis: String(now.getTime()) } }, "request_binding_mismatch"],
    ["expired token", { requestDetails: { requestPackageName: PI_PACKAGE, requestHash: hash, timestampMillis: String(now.getTime() - 10 * 60_000) } }, "token_expired"],
    ["unrecognised binary", { appIntegrity: { appRecognitionVerdict: "UNRECOGNIZED_VERSION", packageName: PI_PACKAGE, certificateSha256Digest: [Buffer.from(PI_CERT_HEX, "hex").toString("base64url")] } }, "app_not_play_recognized"],
    ["wrong signing certificate", { appIntegrity: { appRecognitionVerdict: "PLAY_RECOGNIZED", packageName: PI_PACKAGE, certificateSha256Digest: ["AAAA"] } }, "signing_certificate_not_allowed"],
    ["basic integrity only", { deviceIntegrity: { deviceRecognitionVerdict: ["MEETS_BASIC_INTEGRITY"] } }, "device_integrity_not_met"],
  ])("rejects %s", (_label, override, reason) => {
    const result = evaluatePlayIntegrityPayload(pi.goodPayload(hash, now, override), { expectedRequestHash: hash, now }, piConfig);
    expect(result.outcome).toBe("rejected");
    expect(result.reasons).toContain(reason);
  });
  it("enforces licensing when configured", () => {
    const result = evaluatePlayIntegrityPayload(pi.goodPayload(hash, now, { accountDetails: { appLicensingVerdict: "UNLICENSED" } }), { expectedRequestHash: hash, now }, { ...piConfig, requireLicensed: true });
    expect(result.reasons).toContain("app_not_licensed");
  });
});

describe("E4 Android enrollment with Play Integrity (MOCKED Google endpoints)", () => {
  async function android() {
    const pi = mockedPlayIntegrity();
    const h = createHarness({ playIntegrity: pi.verifier });
    const client = new TestClient(h, uid(), "user", "android");
    await enrollInstallation(client);
    const challenge = await signedPost(client, `/api/enrollment/installations/${client.installationId}/challenges`, { purpose: "attestation" });
    expect(challenge.status).toBe(201);
    expect(challenge.body.provider).toBe("google_play_integrity");
    expect(challenge.body.binding.requestHash).toBe(playIntegrityRequestHash(client.installationId!, challenge.body.challenge));
    return { pi, h, client, challenge: challenge.body.challenge as string, requestHash: challenge.body.binding.requestHash as string };
  }

  it("verifies server-side, reaches L2, then L3 after identifier capture", async () => {
    const { pi, h, client, challenge, requestHash } = await android();
    const token = pi.issue(pi.goodPayload(requestHash, h.now.value));
    const response = await signedPost(client, "/api/enrollment/consumer/attestation", { challenge, integrityToken: token });
    expect(response.status).toBe(200);
    expect(response.body.outcome).toBe("verified");
    expect(response.body.status.level).toBe("L2");
    expect(pi.calls.some((url) => url.includes(`${PI_PACKAGE}:decodeIntegrityToken`))).toBe(true);
    const stored = await h.deps.attestations.findOne({ installationId: client.installationId });
    expect(JSON.stringify(stored)).not.toContain(token); // only a digest is retained
    const capture = await signedPost(client, "/api/enrollment/consumer/identifiers", { identifierType: "imei1", value: "356938035643809", captureMethod: "camera_barcode", idempotencyKey: "cap-0001-abc" });
    expect(capture.status).toBe(201);
    expect(capture.body.status.level).toBe("L3");
  });

  it("ignores a client-submitted success boolean (schema rejects it)", async () => {
    const { client, challenge } = await android();
    const response = await signedPost(client, "/api/enrollment/consumer/attestation", { challenge, verified: true, integrityToken: "x".repeat(40) });
    expect(response.status).toBe(400);
  });

  it("rejects replayed evidence and records a high-confidence replay event", async () => {
    const { pi, h, client, challenge, requestHash } = await android();
    const token = pi.issue(pi.goodPayload(requestHash, h.now.value));
    expect((await signedPost(client, "/api/enrollment/consumer/attestation", { challenge, integrityToken: token })).status).toBe(200);
    const second = await signedPost(client, `/api/enrollment/installations/${client.installationId}/challenges`, { purpose: "attestation" });
    const replay = await signedPost(client, "/api/enrollment/consumer/attestation", { challenge: second.body.challenge, integrityToken: token });
    expect(replay.status).toBe(409);
    expect((await h.deps.riskEvents.findOne({ type: "attestation_replay" }))?.category).toBe("high");
  });

  it("rejects a token bound to a different challenge, restricts sensitive actions and caps the level", async () => {
    const { pi, h, client, challenge } = await android();
    const token = pi.issue(pi.goodPayload(playIntegrityRequestHash(client.installationId!, "some-other-challenge-value-000"), h.now.value));
    const response = await signedPost(client, "/api/enrollment/consumer/attestation", { challenge, integrityToken: token });
    expect(response.body.outcome).toBe("rejected");
    expect(response.body.status.level).toBe("L1");
    const installation = await h.deps.installations.findOne({ _id: client.installationId });
    expect(installation!.restrictions.sensitiveActionsBlocked).toBe(true);
  });

  it("rejects the wrong app identity", async () => {
    const { pi, h, client, challenge, requestHash } = await android();
    const token = pi.issue(pi.goodPayload(requestHash, h.now.value, { appIntegrity: { appRecognitionVerdict: "PLAY_RECOGNIZED", packageName: "com.repackaged.simtrace", certificateSha256Digest: ["Zm9v"] } }));
    const response = await signedPost(client, "/api/enrollment/consumer/attestation", { challenge, integrityToken: token });
    expect(response.body.outcome).toBe("rejected");
    expect((await h.deps.riskEvents.findOne({ type: "attestation_app_unrecognized" }))).toBeTruthy();
  });

  it("rejects an expired challenge", async () => {
    const { pi, h, client, challenge, requestHash } = await android();
    h.advance(400);
    const token = pi.issue(pi.goodPayload(requestHash, h.now.value));
    expect((await signedPost(client, "/api/enrollment/consumer/attestation", { challenge, integrityToken: token })).status).toBe(400);
  });

  it("reports provider unavailability transparently without granting L2", async () => {
    const { pi, h, client, challenge } = await android();
    pi.setUnreachable(true);
    const response = await signedPost(client, "/api/enrollment/consumer/attestation", { challenge, integrityToken: pi.issue({}) });
    expect(response.body.outcome).toBe("unavailable");
    expect(response.body.status.level).toBe("L1");
    expect(await h.deps.riskEvents.countDocuments({})).toBe(0);
  });

  it("reports not_configured when the server has no Play Integrity credentials", async () => {
    const h = createHarness(); // default verifier: unconfigured
    const client = new TestClient(h, uid(), "user", "android");
    await enrollInstallation(client);
    const challenge = await signedPost(client, `/api/enrollment/installations/${client.installationId}/challenges`, { purpose: "attestation" });
    expect(challenge.body.serverConfigured).toBe(false);
    const response = await signedPost(client, "/api/enrollment/consumer/attestation", { challenge: challenge.body.challenge, integrityToken: "x".repeat(64) });
    expect(response.body.outcome).toBe("not_configured");
    expect(response.body.status.level).toBe("L1");
    expect(response.body.status.outstanding.find((r: any) => r.key === "integrity_verified").detail).toMatch(/not yet configured/);
  });

  it("web installations cannot request attestation and are told why", async () => {
    const h = createHarness();
    const client = new TestClient(h, uid());
    await enrollInstallation(client);
    const response = await signedPost(client, `/api/enrollment/installations/${client.installationId}/challenges`, { purpose: "attestation" });
    expect(response.status).toBe(422);
  });
});

describe("E4 iOS App Attest (SYNTHETIC PKI — not Apple-issued)", () => {
  let pki: SyntheticPki;
  beforeAll(() => { pki = syntheticPki(); });

  async function ios() {
    const verifier = new AppleAppAttestVerifier({ teamId: AA_TEAM, bundleId: AA_BUNDLE, rootCaPem: pki.rootPem, allowDevelopmentEnvironment: false });
    const h = createHarness({ appAttest: verifier });
    // Synthetic certificates are valid from their creation second; run the clock slightly ahead so
    // certificates generated during the test are never "not yet valid" (second-boundary race).
    h.now.value = new Date(Date.now() + 60_000);
    const client = new TestClient(h, uid(), "user", "ios");
    await enrollInstallation(client);
    const challenge = await signedPost(client, `/api/enrollment/installations/${client.installationId}/challenges`, { purpose: "attestation" });
    return { h, client, challenge: challenge.body.challenge as string, clientDataHash: appAttestClientDataHash(client.installationId!, challenge.body.challenge) };
  }

  it("verifies the attestation chain, nonce, key id and app identity; binds the key; subsequent requests need valid assertions", async () => {
    const { h, client, challenge, clientDataHash } = await ios();
    const att = buildAttestation(pki, { clientDataHash });
    const response = await signedPost(client, "/api/enrollment/consumer/attestation", { challenge, appAttestKeyId: att.keyId, attestationObject: att.attestationObject });
    expect(response.status).toBe(200);
    expect({ outcome: response.body.outcome, reasons: response.body.reasons }).toEqual({ outcome: "verified", reasons: [] });
    expect(response.body.status.level).toBe("L2");
    // Without an assertion, signed requests are now refused.
    const capPath = "/api/enrollment/consumer/capabilities";
    const body = { items: [{ capability: "camera", platformSupport: "supported", permissionState: "granted" }] };
    expect((await request(h.app).put(capPath).set(client.signedHeaders("PUT", capPath, body)).send(body)).status).toBe(401);
    client.assert = (canonical) => att.assert(canonical);
    expect((await request(h.app).put(capPath).set(client.signedHeaders("PUT", capPath, body)).send(body)).status).toBe(200);
    // Counter regression → critical, installation credentials revoked.
    client.assert = (canonical) => att.assert(canonical, 1);
    const regression = await request(h.app).put(capPath).set(client.signedHeaders("PUT", capPath, body)).send(body);
    expect(regression.status).toBe(401);
    const event = await h.deps.riskEvents.findOne({ type: "app_attest_counter_regression" });
    expect(event?.category).toBe("critical");
    expect((await h.deps.installations.findOne({ _id: client.installationId }))!.status).toBe("compromised");
  });

  it.each([
    ["wrong app identity (bundle)", { bundleId: "com.attacker.app" }, "app_identity_mismatch"],
    ["nonce not bound to the challenge", { nonceOverride: Buffer.alloc(32, 7) }, "nonce_mismatch"],
    ["non-zero counter", { counter: 3 }, "counter_not_zero"],
    ["development environment in production", { aaguid: Buffer.from("appattestdevelop") }, "development_environment_not_allowed"],
    ["untrusted certificate chain", { signWithRoot: "untrusted" as const }, "certificate_chain_invalid"],
  ])("rejects %s", async (_label, override, reason) => {
    const { client, challenge, clientDataHash } = await ios();
    const att = buildAttestation(pki, { clientDataHash, ...override });
    const response = await signedPost(client, "/api/enrollment/consumer/attestation", { challenge, appAttestKeyId: att.keyId, attestationObject: att.attestationObject });
    expect(response.body.outcome).toBe("rejected");
    expect(response.body.reasons).toContain(reason);
    expect(response.body.status.level).toBe("L1");
  });

  it("is not_configured without the operator-supplied Apple root certificate", async () => {
    const verifier = new AppleAppAttestVerifier({ teamId: AA_TEAM, bundleId: AA_BUNDLE, allowDevelopmentEnvironment: false });
    expect(verifier.configured).toBe(false);
    const result = await verifier.verifyAttestation({ keyId: "a", attestationObject: "b", clientDataHash: Buffer.alloc(32), now: new Date() });
    expect(result.outcome).toBe("not_configured");
  });
});

describe("CBOR decoder hardening", () => {
  it("round-trips the subset used by App Attest", () => {
    const value = new Map<any, any>([["a", Buffer.from([1, 2])], ["b", [1, -5, "x", true, null]]]);
    expect(decodeCbor(encodeCbor(value))).toEqual(value);
  });
  it("rejects trailing bytes, indefinite lengths, tags and truncation", () => {
    expect(() => decodeCbor(Buffer.concat([encodeCbor(1), Buffer.from([0])]))).toThrow(CborError);
    expect(() => decodeCbor(Buffer.from([0x5f]))).toThrow(CborError);
    expect(() => decodeCbor(Buffer.from([0xc0, 0x01]))).toThrow(CborError);
    expect(() => decodeCbor(Buffer.from([0x59, 0xff]))).toThrow(CborError);
  });
});
