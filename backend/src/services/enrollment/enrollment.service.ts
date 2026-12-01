/**
 * E3/E4 — Consumer enrollment orchestration: enrollment record, canonical device link,
 * identifier capture with provenance, server-side attestation, capability registry and
 * status computation. All levels are computed from server-held evidence only.
 */
import { Types } from "mongoose";
import { AppError } from "../../utils/AppError.js";
import {
  hashDeviceIdentifier, hashTypedDeviceIdentifier, isValidDeviceIdentifier, maskDeviceIdentifier, normalizeDeviceIdentifier,
} from "../deviceIdentifier.service.js";
import { appendEvent, audit, newId, type Actor, type EnrollmentDeps } from "./context.js";
import { sha256Hex } from "./crypto.js";
import { evaluateLevel, type LevelEvidence, type LevelResult } from "./levels.js";
import { assertInstallationUnrestricted, consumeChallenge, issueChallenge, serializeInstallation } from "./installations.js";
import { raiseRiskSignal, type RiskSignalType } from "./risk.js";
import { playIntegrityRequestHash } from "./attestation/playIntegrity.js";
import { appAttestClientDataHash } from "./attestation/appAttest.js";
import { evaluateEnterpriseEvidence } from "./enterprise.js";
import { DuplicateKeyError } from "./store.js";
import {
  CAPABILITIES, type AttestationDoc, type Capability, type CapabilityDoc, type ConsentState, type EnrollmentDoc,
  type InstallationDoc, type PermissionState, type PlatformSupport,
} from "./types.js";

export const FORMAT_ONLY_NOTICE = "Format validated — authoritative network verification unavailable.";

// ── Enrollment record ───────────────────────────────────────────────────────

export async function startConsumerEnrollment(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc): Promise<EnrollmentDoc> {
  const existing = await deps.enrollments.findOne({ installationId: installation._id, track: "consumer" });
  if (existing) return existing;
  const now = deps.clock();
  const enrollment: EnrollmentDoc = {
    _id: newId(),
    userId: actor.userId,
    installationId: installation._id,
    deviceId: installation.deviceId,
    track: "consumer",
    level: "L0",
    levelComputedAt: now,
    status: "in_progress",
    levelHistory: [],
    createdAt: now,
    updatedAt: now,
  };
  try {
    await deps.enrollments.insertOne(enrollment);
  } catch (error) {
    if (error instanceof DuplicateKeyError) {
      const raced = await deps.enrollments.findOne({ installationId: installation._id, track: "consumer" });
      if (raced) return raced;
    }
    throw error;
  }
  await deps.installations.findOneAndUpdate({ _id: installation._id }, { $set: { enrollmentId: enrollment._id, updatedAt: now } });
  await appendEvent(deps, { installationId: installation._id, enrollmentId: enrollment._id, type: "enrollment_started", actorId: actor.userId, userId: actor.userId, data: { track: "consumer" } });
  await audit(deps, actor, "device_enrollment.started", enrollment._id, { track: "consumer" });
  return (await recomputeLevel(deps, enrollment._id, "enrollment_started")).enrollment;
}

async function requireEnrollment(deps: EnrollmentDeps, installation: InstallationDoc): Promise<EnrollmentDoc> {
  const enrollment = await deps.enrollments.findOne({ installationId: installation._id, status: { $in: ["in_progress", "completed"] } }, { sort: { createdAt: -1 } });
  if (!enrollment) throw new AppError("Start enrollment for this installation first.", 409, "ENROLLMENT_NOT_STARTED");
  return enrollment;
}

async function linkDevice(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc, enrollment: EnrollmentDoc, deviceId: string, how: string): Promise<void> {
  if (installation.deviceId && installation.deviceId !== deviceId) {
    throw new AppError("This installation is already linked to a different device.", 409, "INSTALLATION_DEVICE_ALREADY_LINKED");
  }
  const now = deps.clock();
  await deps.installations.findOneAndUpdate({ _id: installation._id }, { $set: { deviceId, updatedAt: now } });
  await deps.enrollments.findOneAndUpdate({ _id: enrollment._id }, { $set: { deviceId, updatedAt: now } });
  await appendEvent(deps, { installationId: installation._id, enrollmentId: enrollment._id, type: "device_linked", actorId: actor.userId, userId: actor.userId, data: { deviceId, how } });
  const concurrent = await deps.installations.countDocuments({ deviceId, status: "active" });
  if (concurrent > 3) {
    await raiseRiskSignal(deps, {
      type: "simultaneous_installations", evidenceSource: "installation_registry",
      explanation: `${concurrent} active SIMTRACE installations are linked to this device.`,
      userId: actor.userId, deviceId, installationId: installation._id, dedupeOn: deviceId,
    }, actor);
  }
}

/** Link an already-registered canonical device that the actor owns. */
export async function linkExistingDevice(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc, deviceId: string) {
  const enrollment = await requireEnrollment(deps, installation);
  const device = await deps.devices.getById(deviceId);
  if (!device || device.ownerId !== actor.userId || ["removed", "revoked"].includes(device.status)) throw AppError.notFound("Device not found");
  await linkDevice(deps, actor, installation, enrollment, device.id, "existing_owned_device");
  await audit(deps, actor, "device_enrollment.device_linked", enrollment._id, { deviceId: device.id });
  return recomputeLevel(deps, enrollment._id, "device_linked");
}

// ── Identifier capture with provenance ──────────────────────────────────────

export type ConsumerCaptureMethod = "manual_entry" | "camera_barcode";

export async function captureIdentifier(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc, input: {
  identifierType: "imei1" | "imei2" | "serial_number";
  value: string;
  captureMethod: ConsumerCaptureMethod | "os_api_reported";
  idempotencyKey: string;
  make?: string; model?: string; deviceName?: string;
}) {
  const enrollment = await requireEnrollment(deps, installation);
  if (input.captureMethod === "os_api_reported" && input.identifierType !== "serial_number") {
    // Ordinary Android (API 29+) and all iOS apps cannot read IMEI. Never accept a claim that they did.
    throw new AppError("IMEI cannot be read by ordinary consumer apps on this platform. Enter it manually or scan the box/settings barcode.", 422, "IDENTIFIER_SOURCE_NOT_AVAILABLE");
  }
  if (input.captureMethod === "os_api_reported" && installation.platform !== "android") {
    throw new AppError("This platform does not expose hardware serial numbers to consumer apps.", 422, "IDENTIFIER_SOURCE_NOT_AVAILABLE");
  }
  const prior = await deps.identifierObservations.findOne({ actorId: actor.userId, idempotencyKey: input.idempotencyKey, installationId: installation._id });
  if (prior) return { observation: serializeObservation(prior), status: await enrollmentStatus(deps, actor, installation._id) };

  const normalized = normalizeDeviceIdentifier(String(input.value ?? "")).toUpperCase();
  let validation: "valid" | "not_applicable";
  if (input.identifierType === "serial_number") {
    if (!/^[A-Z0-9]{4,40}$/.test(normalized)) throw new AppError("Enter a valid serial number (4–40 letters or digits).", 400, "IDENTIFIER_FORMAT_INVALID");
    validation = "not_applicable";
  } else {
    if (!/^\d{15}$/.test(normalized)) throw new AppError("An IMEI must be exactly 15 digits.", 400, "IDENTIFIER_FORMAT_INVALID");
    if (!isValidDeviceIdentifier(normalized)) throw new AppError("This IMEI fails the Luhn check digit validation. Check the number and try again.", 400, "IDENTIFIER_CHECKSUM_INVALID");
    validation = "valid";
  }

  const now = deps.clock();
  let deviceId = enrollment.deviceId ?? installation.deviceId;
  let verificationStatus: "matched" | "conflict" | "unresolved" = "unresolved";
  const conflictDeviceIds: string[] = [];

  if (input.identifierType !== "serial_number") {
    const registryHash = hashDeviceIdentifier(normalized);
    const registered = await deps.devices.findByIdentifierHash(registryHash);
    if (registered) {
      if (deviceId && registered.id === deviceId) verificationStatus = "matched";
      else if (!deviceId && registered.ownerId === actor.userId) {
        deviceId = registered.id;
        await linkDevice(deps, actor, installation, enrollment, registered.id, "identifier_matches_owned_device");
        verificationStatus = "matched";
      } else {
        conflictDeviceIds.push(registered.id);
        verificationStatus = "conflict";
      }
    } else if (!deviceId && input.identifierType === "imei1") {
      const created = await deps.devices.register({
        imei: normalized, ownerId: actor.userId, actorId: actor.userId, make: input.make, model: input.model,
        deviceName: input.deviceName, source: installation.platform === "web" ? "web" : "mobile", method: "consumer_enrollment_pending_verification",
      });
      deviceId = created.id;
      await linkDevice(deps, actor, installation, enrollment, created.id, "registered_from_enrollment");
      verificationStatus = "matched";
    }
    // Cross-type conflict: the same physical identifier observed against another device.
    const otherHashes = [hashTypedDeviceIdentifier("imei1", normalized), hashTypedDeviceIdentifier("imei2", normalized)];
    const observedElsewhere = await deps.identifierObservations.find({ identifierHash: { $in: otherHashes }, deviceId: { $exists: true, $nin: deviceId ? [deviceId] : [] } }, { limit: 5 });
    for (const observation of observedElsewhere) {
      const otherId = String(observation.deviceId);
      if (otherId && otherId !== deviceId && !conflictDeviceIds.includes(otherId)) { conflictDeviceIds.push(otherId); verificationStatus = "conflict"; }
    }
  }

  const observation = {
    _id: new Types.ObjectId().toHexString(), // existing collection uses ObjectId keys
    observationRef: `OBS-ENR-${now.getTime().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    deviceId: verificationStatus === "conflict" ? undefined : deviceId,
    identifierType: input.identifierType,
    identifierHash: hashTypedDeviceIdentifier(input.identifierType, normalized),
    maskedValue: maskDeviceIdentifier(normalized),
    captureMethod: input.captureMethod,
    captureSource: `simtrace_${installation.platform}_enrollment`,
    actorId: actor.userId,
    installationId: installation._id,
    provenanceAuthority: input.captureMethod === "os_api_reported" ? "os_reported" as const : "user_supplied" as const,
    capturedAt: now,
    receivedAt: now,
    validation,
    verificationStatus,
    conflictDeviceIds,
    idempotencyKey: input.idempotencyKey,
  };
  await deps.identifierObservations.insertOne(observation);
  await appendEvent(deps, {
    installationId: installation._id, enrollmentId: enrollment._id, type: "identifier_captured", actorId: actor.userId, userId: actor.userId,
    data: { identifierType: input.identifierType, captureMethod: input.captureMethod, provenanceAuthority: observation.provenanceAuthority, verificationStatus },
  });
  await audit(deps, actor, "device_enrollment.identifier_captured", enrollment._id, {
    identifierType: input.identifierType, captureMethod: input.captureMethod, verificationStatus, masked: observation.maskedValue,
  });
  if (verificationStatus === "conflict") {
    const otherOwned = conflictDeviceIds.length > 0;
    await raiseRiskSignal(deps, {
      type: otherOwned && !deviceId ? "identifier_claimed_by_other_account" : "conflicting_identifier_evidence",
      evidenceSource: `identifier_capture:${input.captureMethod}`,
      explanation: "The captured identifier is already associated with a different SIMTRACE device record. This is a conflict to review, not proof of cloning.",
      userId: actor.userId, installationId: installation._id, deviceId: deviceId ?? undefined,
      dedupeOn: `${installation._id}:${observation.identifierHash}`,
    }, actor);
  }
  await recomputeLevel(deps, enrollment._id, "identifier_captured");
  return {
    observation: serializeObservation(observation),
    notice: verificationStatus === "conflict"
      ? "This identifier cannot be linked automatically. Submit an ownership claim if you believe this is your device."
      : FORMAT_ONLY_NOTICE,
    status: await enrollmentStatus(deps, actor, installation._id),
  };
}

function serializeObservation(observation: any) {
  return {
    observationRef: observation.observationRef,
    identifierType: observation.identifierType,
    maskedValue: observation.maskedValue,
    captureMethod: observation.captureMethod,
    provenanceAuthority: observation.provenanceAuthority,
    validation: observation.validation,
    verificationStatus: observation.verificationStatus,
    authoritativeVerification: observation.provenanceAuthority === "authoritative" ? "verified_by_authorised_provider" : "unavailable",
    capturedAt: observation.capturedAt,
  };
}

// ── Attestation ─────────────────────────────────────────────────────────────

export async function requestAttestationChallenge(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc) {
  if (installation.platform === "web") throw new AppError("Platform attestation is not available for web installations.", 422, "ATTESTATION_UNSUPPORTED_PLATFORM");
  const configured = installation.platform === "android" ? deps.playIntegrity.configured : deps.appAttest.configured;
  const challenge = await issueChallenge(deps, { userId: actor.userId, installationId: installation._id, purpose: "attestation" });
  return {
    ...challenge,
    provider: installation.platform === "android" ? "google_play_integrity" : "apple_app_attest",
    serverConfigured: configured,
    binding: installation.platform === "android"
      ? { requestHash: playIntegrityRequestHash(installation._id, challenge.challenge) }
      : { clientDataHash: appAttestClientDataHash(installation._id, challenge.challenge).toString("base64") },
  };
}

const ATTESTATION_SIGNAL: Record<string, RiskSignalType> = {
  request_binding_mismatch: "attestation_replay",
  app_not_play_recognized: "attestation_app_unrecognized",
  signing_certificate_not_allowed: "attestation_app_unrecognized",
  app_package_mismatch: "attestation_app_unrecognized",
  request_package_mismatch: "attestation_app_unrecognized",
  app_identity_mismatch: "attestation_app_unrecognized",
  token_expired: "attestation_expired",
};

export async function submitAttestation(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc, input: {
  challenge: string; integrityToken?: string; appAttestKeyId?: string; attestationObject?: string;
}) {
  if (installation.platform === "web") throw new AppError("Platform attestation is not available for web installations.", 422, "ATTESTATION_UNSUPPORTED_PLATFORM");
  const enrollment = await requireEnrollment(deps, installation);
  const challengeDoc = await consumeChallenge(deps, { userId: actor.userId, installationId: installation._id, purpose: "attestation", challenge: input.challenge });
  const now = deps.clock();
  const provider = installation.platform === "android" ? "google_play_integrity" as const : "apple_app_attest" as const;
  const evidence = installation.platform === "android" ? input.integrityToken : input.attestationObject;
  if (!evidence) throw new AppError(installation.platform === "android" ? "integrityToken is required" : "attestationObject is required", 400, "ATTESTATION_EVIDENCE_MISSING");
  const evidenceDigest = sha256Hex(evidence);

  // Replay: the same evidence can only ever be submitted once.
  if (await deps.attestations.findOne({ evidenceDigest })) {
    await raiseRiskSignal(deps, {
      type: "attestation_replay", evidenceSource: provider, explanation: "Previously submitted attestation evidence was presented again.",
      userId: actor.userId, installationId: installation._id, deviceId: installation.deviceId, dedupeOn: evidenceDigest,
    }, actor);
    throw new AppError("This attestation has already been used.", 409, "ATTESTATION_REPLAYED");
  }

  let outcome: AttestationDoc["outcome"];
  let reasons: string[];
  let verdict: Record<string, unknown> = {};
  if (provider === "google_play_integrity") {
    const result = await deps.playIntegrity.verify({ token: evidence, expectedRequestHash: playIntegrityRequestHash(installation._id, input.challenge), now });
    outcome = result.outcome; reasons = result.reasons; verdict = result.verdict;
  } else {
    if (!input.appAttestKeyId) throw new AppError("appAttestKeyId is required", 400, "ATTESTATION_EVIDENCE_MISSING");
    const result = await deps.appAttest.verifyAttestation({ keyId: input.appAttestKeyId, attestationObject: evidence, clientDataHash: appAttestClientDataHash(installation._id, input.challenge), now });
    outcome = result.outcome; reasons = result.reasons;
    verdict = { environment: result.environment, receiptDigest: result.receiptDigest };
    if (result.outcome === "verified") {
      await deps.installations.findOneAndUpdate({ _id: installation._id }, {
        $set: { appAttest: { keyId: input.appAttestKeyId, publicKeySpki: result.publicKeySpki!, counter: 0, environment: result.environment!, attestedAt: now }, updatedAt: now },
      });
    }
  }

  const record: AttestationDoc = {
    _id: newId(), installationId: installation._id, userId: actor.userId, platform: installation.platform, provider, outcome, reasons, verdict,
    evidenceDigest: outcome === "not_configured" || outcome === "unavailable" ? undefined : evidenceDigest,
    challengeId: challengeDoc._id, verifiedAt: now,
    expiresAt: outcome === "verified" ? new Date(now.getTime() + deps.config.attestationValiditySeconds * 1000) : undefined,
    createdAt: now,
  };
  try {
    await deps.attestations.insertOne(record);
  } catch (error) {
    if (error instanceof DuplicateKeyError) throw new AppError("This attestation has already been used.", 409, "ATTESTATION_REPLAYED");
    throw error;
  }
  await appendEvent(deps, { installationId: installation._id, enrollmentId: enrollment._id, type: "attestation_evaluated", actorId: actor.userId, userId: actor.userId, data: { provider, outcome, reasons } });
  await audit(deps, actor, "device_enrollment.attestation", enrollment._id, { provider, outcome, reasons });

  if (outcome === "rejected") {
    const signal = reasons.map((reason) => ATTESTATION_SIGNAL[reason]).find(Boolean) ?? "attestation_invalid";
    await raiseRiskSignal(deps, {
      type: signal, evidenceSource: provider,
      explanation: `Server-side ${provider === "google_play_integrity" ? "Play Integrity" : "App Attest"} verification failed: ${reasons.join(", ")}.`,
      userId: actor.userId, installationId: installation._id, deviceId: installation.deviceId, dedupeOn: `${installation._id}:${reasons.join(",")}`,
    }, actor);
  }
  if (outcome === "verified") {
    // Transient integrity failures are auto-cleared by a fresh verified attestation; replay and
    // unrecognised-app findings remain for reviewer resolution.
    const transient = await deps.riskEvents.find({ installationId: installation._id, type: { $in: ["attestation_invalid", "attestation_expired"] }, resolutionState: "open" });
    for (const event of transient) {
      await deps.riskEvents.findOneAndUpdate({ _id: event._id, resolutionState: "open" }, { $set: { resolutionState: "resolved_benign", resolvedBy: "system:attestation", resolvedAt: now, resolutionNote: "Superseded by a fresh verified attestation." } });
    }
    const remaining = await deps.riskEvents.countDocuments({ installationId: installation._id, category: { $in: ["high", "critical"] }, resolutionState: { $in: ["open", "acknowledged"] } });
    if (remaining === 0) {
      await deps.installations.findOneAndUpdate({ _id: installation._id, status: "active" }, { $set: { "restrictions.sensitiveActionsBlocked": false, updatedAt: now } });
    }
  }
  const status = await enrollmentStatus(deps, actor, installation._id);
  return { outcome, reasons, provider, status };
}

// ── Capabilities ────────────────────────────────────────────────────────────

const PURPOSES: Record<Capability, string> = {
  camera: "Scan IMEI barcodes and capture documents or evidence you choose to submit.",
  location_foreground: "Show this device's location to you when you open SIMTRACE and use recovery features you start.",
  location_background: "Optional: keep recovery location updates while SIMTRACE is closed. Off unless you explicitly enable it.",
  bluetooth: "Optional: find nearby accessories or devices you register.",
  microphone: "Optional: record voice evidence only when you press record. Never required for enrollment.",
  notifications: "Security alerts, recovery notifications and device identity warnings.",
  local_network: "Optional: discover devices on your local network when you start that feature.",
};

const UNSUPPORTED: Record<string, Capability[]> = {
  web: ["location_background", "local_network"],
  android: ["local_network"],
  ios: [],
};

export async function reportCapabilities(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc, items: Array<{
  capability: Capability; platformSupport: PlatformSupport; permissionState: PermissionState; consentState?: ConsentState; lastUsedAt?: Date; availabilityReason?: string;
}>) {
  const now = deps.clock();
  const results: CapabilityDoc[] = [];
  for (const item of items) {
    if (!CAPABILITIES.includes(item.capability)) throw AppError.badRequest(`Unknown capability ${String(item.capability)}`);
    let platformSupport = item.platformSupport;
    let permissionState = item.permissionState;
    let availabilityReason = item.availabilityReason;
    // Server-side platform matrix: a client cannot claim access the platform does not offer.
    if (UNSUPPORTED[installation.platform]?.includes(item.capability)) {
      platformSupport = "unsupported"; permissionState = "not_requested"; availabilityReason = `Not offered on ${installation.platform}`;
    }
    if (item.capability === "location_background" && permissionState === "granted") {
      const foreground = await deps.capabilities.findOne({ _id: `${installation._id}:location_foreground` });
      const foregroundGranted = foreground?.permissionState === "granted" || items.some((other) => other.capability === "location_foreground" && other.permissionState === "granted");
      if (!foregroundGranted || item.consentState !== "given") {
        throw new AppError("Background location requires foreground location and explicit consent.", 400, "BACKGROUND_LOCATION_CONSENT_REQUIRED");
      }
    }
    const id = `${installation._id}:${item.capability}`;
    const existing = await deps.capabilities.findOne({ _id: id });
    const consentState: ConsentState = item.consentState ?? existing?.consentState ?? (permissionState === "granted" ? "given" : "not_asked");
    const next: CapabilityDoc = {
      _id: id, installationId: installation._id, userId: actor.userId, capability: item.capability, platformSupport, permissionState, consentState,
      purpose: PURPOSES[item.capability],
      requestedAt: existing?.requestedAt ?? (permissionState !== "not_requested" ? now : undefined),
      changedAt: existing && existing.permissionState === permissionState && existing.consentState === consentState ? existing.changedAt : now,
      lastUsedAt: item.lastUsedAt ?? existing?.lastUsedAt,
      availabilityReason,
    };
    if (!existing) await deps.capabilities.insertOne(next);
    else await deps.capabilities.findOneAndUpdate({ _id: id }, { $set: { ...next } });
    if (!existing || existing.permissionState !== permissionState || existing.consentState !== consentState) {
      await deps.permissionHistory.insertOne({
        _id: newId(), installationId: installation._id, userId: actor.userId, capability: item.capability,
        fromState: existing?.permissionState ?? null, toState: permissionState, fromConsent: existing?.consentState ?? null, toConsent: consentState,
        source: "client_report", occurredAt: now,
      });
    }
    results.push(next);
  }
  await appendEvent(deps, { installationId: installation._id, type: "capabilities_reported", actorId: actor.userId, userId: actor.userId, data: { capabilities: items.map((item) => item.capability) } });
  return results;
}

export async function withdrawCapabilityConsent(deps: EnrollmentDeps, actor: Actor, installationId: string, capability: Capability) {
  const id = `${installationId}:${capability}`;
  const existing = await deps.capabilities.findOne({ _id: id, userId: actor.userId });
  if (!existing) throw AppError.notFound("Capability not found");
  const now = deps.clock();
  const updated = await deps.capabilities.findOneAndUpdate({ _id: id, userId: actor.userId }, { $set: { consentState: "withdrawn", changedAt: now, availabilityReason: "Consent withdrawn by user" } });
  await deps.permissionHistory.insertOne({
    _id: newId(), installationId, userId: actor.userId, capability, fromState: existing.permissionState, toState: existing.permissionState,
    fromConsent: existing.consentState, toConsent: "withdrawn", source: "user_withdrawal", occurredAt: now,
  });
  await audit(deps, actor, "device_capability.consent_withdrawn", installationId, { capability });
  return updated;
}

// ── Level computation & status ──────────────────────────────────────────────

export async function gatherEvidence(deps: EnrollmentDeps, enrollment: EnrollmentDoc): Promise<LevelEvidence> {
  const installation = await deps.installations.findOne({ _id: enrollment.installationId });
  const now = deps.clock();
  const attestation = await deps.attestations.findOne({ installationId: enrollment.installationId, outcome: { $in: ["verified", "rejected"] } }, { sort: { verifiedAt: -1 } });
  const lastAny = attestation ?? await deps.attestations.findOne({ installationId: enrollment.installationId }, { sort: { verifiedAt: -1 } });
  let fresh = Boolean(attestation && attestation.outcome === "verified" && attestation.expiresAt && attestation.expiresAt > now);
  if (!fresh && installation?.appAttest) {
    const last = installation.appAttest.lastAssertionAt ?? installation.appAttest.attestedAt;
    fresh = now.getTime() - new Date(last).getTime() < deps.config.attestationValiditySeconds * 1000;
  }
  const deviceId = enrollment.deviceId;
  const observations = deviceId ? await deps.identifierObservations.find({ deviceId, validation: { $in: ["valid", "not_applicable"] } }) : [];
  const installationConflicts = await deps.identifierObservations.countDocuments({ installationId: enrollment.installationId, verificationStatus: "conflict" });
  const openIdentityRisk = await deps.riskEvents.countDocuments({
    ...(deviceId ? { $or: [{ deviceId }, { installationId: enrollment.installationId }] } : { installationId: enrollment.installationId }),
    type: { $in: ["conflicting_identifier_evidence", "identifier_claimed_by_other_account", "unexpected_identity_change"] },
    resolutionState: { $in: ["open", "acknowledged"] },
  });
  const openHigh = await deps.riskEvents.countDocuments({ installationId: enrollment.installationId, category: { $in: ["high", "critical"] }, resolutionState: { $in: ["open", "acknowledged"] } });
  const platform = installation?.platform ?? "web";
  const evidence: LevelEvidence = {
    track: enrollment.track,
    accountAuthenticated: true,
    installation: installation ? { status: installation.status, hasActiveKey: installation.keys.some((key) => key.keyId === installation.activeKeyId && key.status === "active"), platform } : null,
    enrollmentRecorded: true,
    deviceLinked: Boolean(deviceId),
    integrity: {
      supported: platform !== "web",
      configured: platform === "android" ? deps.playIntegrity.configured : platform === "ios" ? deps.appAttest.configured : false,
      latestOutcome: (installation?.appAttest && fresh) ? "verified" : (lastAny?.outcome ?? null),
      fresh,
      verifiedAt: attestation?.outcome === "verified" ? attestation.verifiedAt : installation?.appAttest?.attestedAt,
    },
    identity: {
      capturedWithProvenance: observations.filter((o) => o.provenanceAuthority || o.captureMethod).length,
      authoritative: observations.filter((o) => o.provenanceAuthority === "authoritative").length,
      conflicts: installationConflicts + openIdentityRisk,
    },
    openHighOrCriticalRisk: openHigh,
  };
  if (enrollment.track === "enterprise") evidence.enterprise = await evaluateEnterpriseEvidence(deps, enrollment);
  return evidence;
}

export async function recomputeLevel(deps: EnrollmentDeps, enrollmentId: string, reason: string): Promise<{ enrollment: EnrollmentDoc; result: LevelResult }> {
  const enrollment = await deps.enrollments.findOne({ _id: enrollmentId });
  if (!enrollment) throw AppError.notFound("Enrollment not found");
  const result = evaluateLevel(await gatherEvidence(deps, enrollment));
  if (result.level === enrollment.level) return { enrollment, result };
  const now = deps.clock();
  const updated = await deps.enrollments.findOneAndUpdate({ _id: enrollment._id }, {
    $set: { level: result.level, levelComputedAt: now, updatedAt: now },
    $push: { levelHistory: { level: result.level, at: now, reason: reason.slice(0, 200) } },
  });
  await appendEvent(deps, { installationId: enrollment.installationId, enrollmentId: enrollment._id, type: "enrollment_level_changed", actorId: "system:level_evaluator", userId: enrollment.userId, data: { from: enrollment.level, to: result.level, reason, cappedBy: result.cappedBy ?? null } });
  return { enrollment: updated ?? enrollment, result };
}

function protectionFeatures(level: string, device: { ownershipVerificationStatus?: string } | null, platform: string) {
  const rank = ["L0", "L1", "L2", "L3", "L4"].indexOf(level);
  return [
    { feature: "remote_installation_revocation", label: "Revoke this installation from any signed-in session", available: rank >= 1 },
    { feature: "signed_sensitive_actions", label: "Sensitive actions require this installation's device-held key", available: rank >= 1 },
    { feature: "integrity_gated_actions", label: "Integrity-gated recovery actions", available: rank >= 2,
      reason: platform === "web" ? "Not available on web: browsers cannot provide platform attestation." : rank < 2 ? "Requires a verified platform integrity check (L2)." : undefined },
    { feature: "identity_conflict_monitoring", label: "Alerts when your registered identifiers appear on another record", available: rank >= 3, reason: rank < 3 ? "Requires identity corroboration (L3)." : undefined },
    { feature: "ownership_transfer_and_delegation", label: "Ownership transfer and delegated access", available: device?.ownershipVerificationStatus === "verified",
      reason: device?.ownershipVerificationStatus === "verified" ? undefined : "Requires verified ownership (submit purchase or carrier evidence)." },
  ];
}

export async function enrollmentStatus(deps: EnrollmentDeps, actor: Actor, installationId: string) {
  const installation = await deps.installations.findOne({ _id: installationId });
  if (!installation || (installation.userId !== actor.userId && !["admin", "super_admin"].includes(actor.role))) throw AppError.notFound("Installation not found");
  const enrollment = await deps.enrollments.findOne({ installationId }, { sort: { createdAt: -1 } });
  const capabilities = await deps.capabilities.find({ installationId });
  const device = installation.deviceId ? await deps.devices.getById(installation.deviceId) : null;
  const attestation = await deps.attestations.findOne({ installationId }, { sort: { verifiedAt: -1 } });
  const riskEvents = await deps.riskEvents.find({ installationId }, { sort: { occurredAt: -1 }, limit: 20 });
  const observations = await deps.identifierObservations.find({ installationId }, { sort: { capturedAt: -1 }, limit: 20 });
  let level = { level: "L0", requirements: [] as any[], outstanding: [] as any[], cappedBy: undefined as string | undefined };
  if (enrollment) level = (await recomputeLevel(deps, enrollment._id, "status_read")).result as any;
  return {
    enrollment: enrollment ? { enrollmentId: enrollment._id, track: enrollment.track, status: enrollment.status, level: level.level, levelHistory: enrollment.levelHistory, completedAt: enrollment.completedAt } : null,
    level: level.level,
    cappedBy: level.cappedBy,
    requirements: level.requirements,
    outstanding: level.outstanding,
    installation: serializeInstallation(installation),
    device: device ? { deviceId: device.id, make: device.make, model: device.model, deviceName: device.deviceName, status: device.status, ownershipVerificationStatus: device.ownershipVerificationStatus } : null,
    account: { status: "authenticated", userId: actor.userId },
    integrity: attestation ? { provider: attestation.provider, outcome: attestation.outcome, reasons: attestation.reasons, verifiedAt: attestation.verifiedAt, expiresAt: attestation.expiresAt } : {
      outcome: installation.platform === "web" ? "unsupported" : "not_performed",
    },
    identity: observations.map(serializeObservation),
    authoritativeIdentifierVerification: deps.config.imeiProvider.configured ? "available" : "unavailable",
    capabilities: capabilities.map((c) => ({ capability: c.capability, platformSupport: c.platformSupport, permissionState: c.permissionState, consentState: c.consentState, purpose: c.purpose, changedAt: c.changedAt, lastUsedAt: c.lastUsedAt, availabilityReason: c.availabilityReason })),
    securityEvents: riskEvents.map((event) => ({ id: event._id, type: event.type, category: event.category, explanation: event.explanation, confidence: event.confidence, recommendedResponse: event.recommendedResponse, resolutionState: event.resolutionState, occurredAt: event.occurredAt })),
    protection: protectionFeatures(level.level, device, installation.platform),
    lastSuccessfulSecurityCheck: installation.lastAuthenticatedAt,
  };
}

export async function completeEnrollment(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc) {
  assertInstallationUnrestricted(installation);
  const enrollment = await requireEnrollment(deps, installation);
  const { result } = await recomputeLevel(deps, enrollment._id, "completion_requested");
  if (result.level === "L0") throw new AppError("Enrollment cannot be completed until the installation key is registered.", 409, "ENROLLMENT_INCOMPLETE", { outstanding: result.outstanding.map((r) => r.key) });
  const now = deps.clock();
  await deps.enrollments.findOneAndUpdate({ _id: enrollment._id }, { $set: { status: "completed", completedAt: enrollment.completedAt ?? now, updatedAt: now } });
  await appendEvent(deps, { installationId: installation._id, enrollmentId: enrollment._id, type: "enrollment_completed", actorId: actor.userId, userId: actor.userId, data: { level: result.level } });
  await audit(deps, actor, "device_enrollment.completed", enrollment._id, { level: result.level });
  return enrollmentStatus(deps, actor, installation._id);
}
