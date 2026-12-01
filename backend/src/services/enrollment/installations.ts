/**
 * E2 — Secure installation identity: issuance, key registration (proof of possession),
 * signed-request verification with replay protection, key rotation, revocation and
 * step-up. A copied installation identifier is useless without the platform-held key.
 */
import { AppError } from "../../utils/AppError.js";
import { appendEvent, audit, isPlatformAdmin, newId, type Actor, type EnrollmentDeps } from "./context.js";
import {
  canonicalRequest, parseInstallationPublicKey, proofOfPossessionPayload, randomToken, sha256Hex, verifyEs256, InstallationCryptoError,
} from "./crypto.js";
import { raiseRiskSignal } from "./risk.js";
import { DuplicateKeyError } from "./store.js";
import type { ChallengeDoc, ChallengePurpose, InstallationDoc, KeyStorageClaim, Platform } from "./types.js";

// ── Challenges ──────────────────────────────────────────────────────────────

export async function issueChallenge(deps: EnrollmentDeps, input: { userId: string; installationId: string; purpose: ChallengePurpose }) {
  const challenge = randomToken(32);
  const now = deps.clock();
  const doc: ChallengeDoc = {
    _id: newId(),
    challengeHash: sha256Hex(challenge),
    userId: input.userId,
    installationId: input.installationId,
    purpose: input.purpose,
    createdAt: now,
    expiresAt: new Date(now.getTime() + deps.config.challengeTtlSeconds * 1000),
    consumedAt: null,
  };
  await deps.challenges.insertOne(doc);
  return { challengeId: doc._id, challenge, purpose: doc.purpose, expiresAt: doc.expiresAt };
}

/** Atomically consumes a challenge. Expired, replayed, foreign or wrong-purpose challenges are rejected identically. */
export async function consumeChallenge(deps: EnrollmentDeps, input: { userId: string; installationId: string; purpose: ChallengePurpose; challenge: string }): Promise<ChallengeDoc> {
  if (typeof input.challenge !== "string" || input.challenge.length < 20 || input.challenge.length > 128) {
    throw new AppError("The challenge is invalid or has expired. Request a new challenge.", 400, "CHALLENGE_INVALID");
  }
  const now = deps.clock();
  const consumed = await deps.challenges.findOneAndUpdate({
    challengeHash: sha256Hex(input.challenge),
    userId: input.userId,
    installationId: input.installationId,
    purpose: input.purpose,
    consumedAt: null,
    expiresAt: { $gt: now },
  }, { $set: { consumedAt: now } });
  if (!consumed) throw new AppError("The challenge is invalid or has expired. Request a new challenge.", 400, "CHALLENGE_INVALID");
  return consumed;
}

// ── Installation lifecycle ──────────────────────────────────────────────────

export function serializeInstallation(installation: InstallationDoc) {
  const activeKey = installation.keys.find((key) => key.keyId === installation.activeKeyId && key.status === "active");
  return {
    installationId: installation._id,
    platform: installation.platform,
    appVersion: installation.appVersion,
    osVersion: installation.osVersion,
    manufacturer: installation.manufacturer,
    model: installation.model,
    status: installation.status,
    deviceId: installation.deviceId,
    activeKey: activeKey ? { keyId: activeKey.keyId, algorithm: activeKey.algorithm, storageClaim: activeKey.storageClaim, createdAt: activeKey.createdAt } : null,
    keyHistory: installation.keys.map((key) => ({ keyId: key.keyId, status: key.status, storageClaim: key.storageClaim, createdAt: key.createdAt, retiredAt: key.retiredAt, revokedAt: key.revokedAt })),
    appAttest: installation.appAttest ? { environment: installation.appAttest.environment, attestedAt: installation.appAttest.attestedAt } : null,
    restrictions: installation.restrictions,
    lastAuthenticatedAt: installation.lastAuthenticatedAt,
    revokedAt: installation.revokedAt,
    revocationReason: installation.revocationReason,
    createdAt: installation.createdAt,
  };
}

export async function getOwnedInstallation(deps: EnrollmentDeps, actor: Actor, installationId: string): Promise<InstallationDoc> {
  const installation = typeof installationId === "string" && /^[0-9a-f-]{36}$/.test(installationId)
    ? await deps.installations.findOne({ _id: installationId })
    : null;
  if (!installation || (installation.userId !== actor.userId && !isPlatformAdmin(actor))) throw AppError.notFound("Installation not found");
  return installation;
}

export async function beginInstallation(deps: EnrollmentDeps, actor: Actor, input: {
  platform: Platform; appVersion: string; osVersion?: string; manufacturer?: string; model?: string;
}) {
  const active = await deps.installations.countDocuments({ userId: actor.userId, status: { $in: ["pending_key", "active"] } });
  if (active >= deps.config.maxActiveInstallationsPerUser) {
    throw new AppError("Too many active installations. Revoke an unused installation first.", 429, "INSTALLATION_LIMIT_REACHED");
  }
  const now = deps.clock();
  const installation: InstallationDoc = {
    _id: newId(),
    userId: actor.userId,
    platform: input.platform,
    appVersion: input.appVersion,
    osVersion: input.osVersion,
    manufacturer: input.manufacturer,
    model: input.model,
    status: "pending_key",
    keys: [],
    failedSignatureCount: 0,
    restrictions: { sensitiveActionsBlocked: false, stepUpRequired: false },
    createdAt: now,
    updatedAt: now,
  };
  await deps.installations.insertOne(installation);
  await appendEvent(deps, { installationId: installation._id, type: "installation_created", actorId: actor.userId, userId: actor.userId, data: { platform: input.platform, appVersion: input.appVersion } });
  await audit(deps, actor, "device_installation.created", installation._id, { platform: input.platform });
  const challenge = await issueChallenge(deps, { userId: actor.userId, installationId: installation._id, purpose: "installation_registration" });
  return { installation: serializeInstallation(installation), challenge };
}

function parseKeyOrThrow(publicKey: string) {
  try {
    return parseInstallationPublicKey(publicKey);
  } catch (error) {
    if (error instanceof InstallationCryptoError) throw new AppError(error.message, 400, "INSTALLATION_PUBLIC_KEY_INVALID");
    throw error;
  }
}

async function assertKeyNotReused(deps: EnrollmentDeps, actor: Actor, keyId: string, installationId: string): Promise<void> {
  const other = await deps.installations.findOne({ "keys.keyId": keyId, _id: { $ne: installationId } });
  if (!other) return;
  // The same public key on two installations is impossible for honest clients
  // (keys are generated inside platform keystores per installation).
  await raiseRiskSignal(deps, {
    type: "installation_key_reuse",
    evidenceSource: "installation_key_registration",
    explanation: "A public key already bound to another SIMTRACE installation was presented for a new installation. The earlier installation's credentials have been revoked as a precaution.",
    userId: other.userId,
    installationId: other._id,
    dedupeOn: keyId,
  }, actor);
  throw new AppError("This installation key cannot be registered.", 409, "INSTALLATION_KEY_REJECTED");
}

export async function registerInstallationKey(deps: EnrollmentDeps, actor: Actor, input: {
  installationId: string; publicKey: string; storageClaim: KeyStorageClaim; challenge: string; proofSignature: string;
}) {
  const installation = await getOwnedInstallation(deps, actor, input.installationId);
  if (installation.userId !== actor.userId) throw AppError.notFound("Installation not found");
  if (installation.status !== "pending_key") throw new AppError("This installation already has a registered key.", 409, "INSTALLATION_KEY_ALREADY_REGISTERED");
  const key = parseKeyOrThrow(input.publicKey);
  if (installation.platform === "web" && input.storageClaim !== "web_crypto_non_extractable") {
    throw new AppError("Web installations can only declare WebCrypto non-extractable key storage.", 400, "INSTALLATION_STORAGE_CLAIM_INVALID");
  }
  if (installation.platform !== "web" && input.storageClaim === "web_crypto_non_extractable") {
    throw new AppError("Mobile installations must use platform key storage.", 400, "INSTALLATION_STORAGE_CLAIM_INVALID");
  }
  await consumeChallenge(deps, { userId: actor.userId, installationId: installation._id, purpose: "installation_registration", challenge: input.challenge });
  const payload = proofOfPossessionPayload({ installationId: installation._id, purpose: "installation_registration", challenge: input.challenge, keyId: key.keyId });
  if (!verifyEs256(key.keyObject, payload, input.proofSignature)) {
    await appendEvent(deps, { installationId: installation._id, type: "installation_key_proof_failed", actorId: actor.userId, userId: actor.userId, data: { keyId: key.keyId } });
    throw new AppError("Proof of key possession failed.", 400, "INSTALLATION_PROOF_INVALID");
  }
  await assertKeyNotReused(deps, actor, key.keyId, installation._id);
  const now = deps.clock();
  let updated: InstallationDoc | null;
  try {
    updated = await deps.installations.findOneAndUpdate({ _id: installation._id, status: "pending_key" }, {
      $set: { status: "active", activeKeyId: key.keyId, lastAuthenticatedAt: now, updatedAt: now },
      $push: { keys: { keyId: key.keyId, algorithm: "ES256", publicKeySpki: key.spkiBase64, storageClaim: input.storageClaim, status: "active", createdAt: now } },
    });
  } catch (error) {
    if (error instanceof DuplicateKeyError) throw new AppError("This installation key cannot be registered.", 409, "INSTALLATION_KEY_REJECTED");
    throw error;
  }
  if (!updated) throw new AppError("This installation already has a registered key.", 409, "INSTALLATION_KEY_ALREADY_REGISTERED");
  await appendEvent(deps, { installationId: installation._id, type: "installation_key_registered", actorId: actor.userId, userId: actor.userId, data: { keyId: key.keyId, storageClaim: input.storageClaim } });
  await audit(deps, actor, "device_installation.key_registered", installation._id, { keyId: key.keyId, storageClaim: input.storageClaim });
  return serializeInstallation(updated);
}

// ── Signed request verification ─────────────────────────────────────────────

export interface SignedRequestInput {
  method: string;
  path: string;
  body?: Buffer;
  headers: { installationId?: string; keyId?: string; timestamp?: string; nonce?: string; signature?: string; appAssertion?: string };
  authenticatedUserId: string;
}

export class SignatureError extends AppError {
  constructor(message: string, readonly reason: string, status = 401) { super(message, status, "INSTALLATION_SIGNATURE_INVALID", { reason }); }
}

async function recordSignatureFailure(deps: EnrollmentDeps, installation: InstallationDoc, reason: string): Promise<void> {
  const updated = await deps.installations.findOneAndUpdate({ _id: installation._id }, { $inc: { failedSignatureCount: 1 }, $set: { updatedAt: deps.clock() } });
  await appendEvent(deps, { installationId: installation._id, type: "signed_request_rejected", actorId: "system:signature_verifier", userId: installation.userId, data: { reason } });
  if (updated && updated.failedSignatureCount >= deps.config.maxFailedSignatures) {
    await raiseRiskSignal(deps, {
      type: "repeated_signature_failures",
      evidenceSource: "installation_signature_verifier",
      explanation: `${updated.failedSignatureCount} consecutive signed requests from this installation failed verification.`,
      userId: installation.userId,
      installationId: installation._id,
      deviceId: installation.deviceId,
      dedupeOn: installation._id,
    });
  }
}

/** Verifies a signed request and returns the authenticated installation. Throws SignatureError on any failure. */
export async function verifySignedRequest(deps: EnrollmentDeps, input: SignedRequestInput): Promise<InstallationDoc> {
  const { installationId, keyId, timestamp, nonce, signature } = input.headers;
  if (!installationId || !keyId || !timestamp || !nonce || !signature) {
    throw new SignatureError("A signed installation request is required for this operation.", "headers_missing");
  }
  if (!/^[0-9a-f-]{36}$/.test(installationId) || !/^[A-Za-z0-9_-]{43}$/.test(keyId) || !/^\d{13}$/.test(timestamp) || !/^[A-Za-z0-9_-]{22,64}$/.test(nonce)) {
    throw new SignatureError("Installation signature headers are malformed.", "headers_malformed");
  }
  const installation = await deps.installations.findOne({ _id: installationId });
  if (!installation) throw new SignatureError("Installation signature could not be verified.", "installation_unknown");
  if (installation.userId !== input.authenticatedUserId) {
    // A valid identifier presented under a different account: never reveal it exists.
    await raiseRiskSignal(deps, {
      type: "installation_identifier_misuse",
      evidenceSource: "installation_signature_verifier",
      explanation: "This installation identifier was presented by a different account.",
      userId: installation.userId,
      installationId: installation._id,
      dedupeOn: `${installation._id}:${input.authenticatedUserId}`,
    });
    throw new SignatureError("Installation signature could not be verified.", "installation_unknown");
  }
  if (installation.status === "revoked" || installation.status === "compromised") {
    throw new SignatureError("This installation has been revoked. Re-enroll the device.", "installation_revoked");
  }
  if (installation.status !== "active") throw new SignatureError("This installation is not active.", "installation_inactive");
  const key = installation.keys.find((candidate) => candidate.keyId === keyId);
  if (!key || key.status !== "active" || installation.activeKeyId !== keyId) {
    await recordSignatureFailure(deps, installation, key ? `key_${key.status}` : "key_unknown");
    throw new SignatureError("Installation signature could not be verified.", key ? "key_not_active" : "key_unknown");
  }
  const now = deps.clock().getTime();
  const skewMs = deps.config.clockSkewSeconds * 1000;
  const requestTime = Number(timestamp);
  if (Math.abs(now - requestTime) > skewMs) {
    await recordSignatureFailure(deps, installation, "timestamp_out_of_window");
    throw new SignatureError("The request timestamp is outside the accepted window. Check the device clock.", "timestamp_out_of_window");
  }
  const payload = canonicalRequest({ method: input.method, path: input.path, installationId, keyId, timestamp, nonce, body: input.body });
  if (!verifyEs256(key.publicKeySpki, payload, signature)) {
    await recordSignatureFailure(deps, installation, "signature_invalid");
    throw new SignatureError("Installation signature could not be verified.", "signature_invalid");
  }
  try {
    await deps.nonces.insertOne({ _id: `${installationId}:${nonce}`, installationId, createdAt: new Date(now), expiresAt: new Date(requestTime + 2 * skewMs) });
  } catch (error) {
    if (error instanceof DuplicateKeyError) {
      await recordSignatureFailure(deps, installation, "nonce_replayed");
      throw new SignatureError("This request has already been processed (replay rejected).", "nonce_replayed");
    }
    throw error;
  }
  // App Attest assertion for iOS installations with an attested key.
  if (installation.appAttest) {
    if (!input.headers.appAssertion) throw new SignatureError("An App Attest assertion is required for this installation.", "assertion_missing");
    const result = deps.appAttest.verifyAssertion({
      assertion: input.headers.appAssertion, clientData: Buffer.from(payload, "utf8"),
      publicKeySpki: installation.appAttest.publicKeySpki, previousCounter: installation.appAttest.counter,
    });
    if (!result.valid) {
      if (result.reasons.includes("counter_not_incremented")) {
        await raiseRiskSignal(deps, {
          type: "app_attest_counter_regression", evidenceSource: "apple_app_attest_assertion",
          explanation: "The App Attest assertion counter did not increase, which indicates a replayed assertion or a copied attestation key.",
          userId: installation.userId, installationId: installation._id, deviceId: installation.deviceId, dedupeOn: installation._id,
        });
      } else {
        await recordSignatureFailure(deps, installation, result.reasons[0] ?? "assertion_invalid");
      }
      throw new SignatureError("App Attest assertion could not be verified.", result.reasons[0] ?? "assertion_invalid");
    }
    const advanced = await deps.installations.findOneAndUpdate(
      { _id: installation._id, "appAttest.counter": { $lt: result.counter! } },
      { $set: { "appAttest.counter": result.counter, "appAttest.lastAssertionAt": new Date(now) } },
    );
    if (!advanced) throw new SignatureError("App Attest assertion was superseded (replay rejected).", "assertion_replayed");
  }
  const refreshed = await deps.installations.findOneAndUpdate({ _id: installation._id }, {
    $set: { failedSignatureCount: 0, lastAuthenticatedAt: new Date(now), updatedAt: new Date(now) },
  });
  return refreshed ?? installation;
}

/** Sensitive operations: block when the risk engine has restricted the installation. */
export function assertInstallationUnrestricted(installation: InstallationDoc): void {
  if (installation.restrictions?.stepUpRequired) {
    throw new AppError("Stronger authentication is required before this action.", 401, "STEP_UP_REQUIRED", { reason: installation.restrictions.reason });
  }
  if (installation.restrictions?.sensitiveActionsBlocked) {
    throw new AppError("Sensitive actions are restricted on this installation pending security review.", 423, "INSTALLATION_RESTRICTED", { reason: installation.restrictions.reason });
  }
}

// ── Rotation, revocation, step-up ───────────────────────────────────────────

export async function rotateInstallationKey(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc, input: {
  newPublicKey: string; storageClaim: KeyStorageClaim; challenge: string; proofSignature: string;
}) {
  assertInstallationUnrestricted(installation);
  const key = parseKeyOrThrow(input.newPublicKey);
  if (key.keyId === installation.activeKeyId) throw new AppError("The new key must differ from the current key.", 400, "INSTALLATION_KEY_UNCHANGED");
  await consumeChallenge(deps, { userId: actor.userId, installationId: installation._id, purpose: "key_rotation", challenge: input.challenge });
  const payload = proofOfPossessionPayload({ installationId: installation._id, purpose: "key_rotation", challenge: input.challenge, keyId: key.keyId });
  if (!verifyEs256(key.keyObject, payload, input.proofSignature)) throw new AppError("Proof of key possession failed.", 400, "INSTALLATION_PROOF_INVALID");
  await assertKeyNotReused(deps, actor, key.keyId, installation._id);
  const now = deps.clock();
  const keys = installation.keys.map((existing) => existing.keyId === installation.activeKeyId && existing.status === "active"
    ? { ...existing, status: "retired" as const, retiredAt: now }
    : existing);
  keys.push({ keyId: key.keyId, algorithm: "ES256", publicKeySpki: key.spkiBase64, storageClaim: input.storageClaim, status: "active", createdAt: now });
  const updated = await deps.installations.findOneAndUpdate(
    { _id: installation._id, status: "active", activeKeyId: installation.activeKeyId },
    { $set: { keys, activeKeyId: key.keyId, updatedAt: now } },
  );
  if (!updated) throw new AppError("The installation changed during key rotation; retry.", 409, "INSTALLATION_ROTATION_CONFLICT");
  await appendEvent(deps, { installationId: installation._id, type: "installation_key_rotated", actorId: actor.userId, userId: actor.userId, data: { fromKeyId: installation.activeKeyId, toKeyId: key.keyId } });
  await audit(deps, actor, "device_installation.key_rotated", installation._id, { fromKeyId: installation.activeKeyId, toKeyId: key.keyId });
  return serializeInstallation(updated);
}

/** Owner (from any authenticated session — supports lost-device recovery) or platform admin. */
export async function revokeInstallation(deps: EnrollmentDeps, actor: Actor, installationId: string, reason: string) {
  const installation = await getOwnedInstallation(deps, actor, installationId);
  if (installation.status === "revoked") return serializeInstallation(installation);
  const now = deps.clock();
  const keys = installation.keys.map((key) => key.status === "revoked" ? key : { ...key, status: "revoked" as const, revokedAt: now, revocationReason: reason });
  const updated = await deps.installations.findOneAndUpdate({ _id: installation._id }, {
    $set: { status: installation.status === "compromised" ? "compromised" : "revoked", keys, revokedAt: now, revokedBy: actor.userId, revocationReason: reason, updatedAt: now },
  });
  await deps.enrollments.updateMany({ installationId: installation._id, status: { $ne: "revoked" } }, { $set: { status: "revoked", level: "L0", levelComputedAt: now, updatedAt: now } });
  await appendEvent(deps, { installationId: installation._id, type: "installation_revoked", actorId: actor.userId, userId: installation.userId, data: { reason, byAdmin: actor.userId !== installation.userId } });
  await audit(deps, actor, "device_installation.revoked", installation._id, { reason, byAdmin: actor.userId !== installation.userId });
  return serializeInstallation(updated ?? installation);
}

/**
 * Step-up: a recently issued account session AND a fresh proof of possession with the
 * active installation key. Clears `stepUpRequired`; `sensitiveActionsBlocked` caused by a
 * high-confidence integrity signal additionally requires a fresh verified attestation
 * (attestation success clears it) or reviewer resolution.
 */
export async function completeStepUp(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc, input: { challenge: string; proofSignature: string }) {
  const now = deps.clock();
  if (!actor.sessionIssuedAt || now.getTime() - actor.sessionIssuedAt.getTime() > deps.config.stepUpMaxSessionAgeSeconds * 1000) {
    throw new AppError("Sign in again, then retry verification.", 401, "STEP_UP_REAUTHENTICATION_REQUIRED");
  }
  const openCritical = await deps.riskEvents.countDocuments({ installationId: installation._id, category: "critical", resolutionState: { $in: ["open", "acknowledged"] } });
  if (openCritical > 0) throw new AppError("This installation is under security review.", 423, "INSTALLATION_UNDER_REVIEW");
  await consumeChallenge(deps, { userId: actor.userId, installationId: installation._id, purpose: "step_up", challenge: input.challenge });
  const key = installation.keys.find((candidate) => candidate.keyId === installation.activeKeyId && candidate.status === "active");
  const payload = proofOfPossessionPayload({ installationId: installation._id, purpose: "step_up", challenge: input.challenge, keyId: key?.keyId ?? "" });
  if (!key || !verifyEs256(key.publicKeySpki, payload, input.proofSignature)) throw new AppError("Proof of key possession failed.", 400, "INSTALLATION_PROOF_INVALID");
  const updated = await deps.installations.findOneAndUpdate({ _id: installation._id }, {
    $set: { "restrictions.stepUpRequired": false, failedSignatureCount: 0, updatedAt: now },
  });
  await appendEvent(deps, { installationId: installation._id, type: "step_up_completed", actorId: actor.userId, userId: actor.userId, data: {} });
  await audit(deps, actor, "device_installation.step_up", installation._id);
  return serializeInstallation(updated ?? installation);
}
