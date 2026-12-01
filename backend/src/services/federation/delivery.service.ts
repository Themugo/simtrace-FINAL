import { FederationDelivery, FederationSigningKey } from "../../models/federation/phase2Models.js";
import { FederationParticipant } from "../../models/federation/federationModels.js";
import { verifyFederationSignature, federationDigest } from "./crypto.service.js";

export async function acceptFederationDelivery(input: { eventId: string; sourceParticipantId: string; targetParticipantId: string; eventType: string; schemaVersion: string; correlationId: string; idempotencyKey: string; payload: unknown; digest: string; keyId: string; signature: string; expiresAt: Date }) {
  if (input.expiresAt <= new Date()) throw Object.assign(new Error("Federation message expired"), { code: "MESSAGE_EXPIRED" });
  if (federationDigest(input.payload) !== input.digest) throw Object.assign(new Error("Payload digest mismatch"), { code: "PAYLOAD_DIGEST_MISMATCH" });
  const [source, target, key] = await Promise.all([
    FederationParticipant.findById(input.sourceParticipantId).lean(), FederationParticipant.findById(input.targetParticipantId).lean(),
    FederationSigningKey.findOne({ keyId: input.keyId, participantId: input.sourceParticipantId, status: { $in: ["active", "retiring"] }, validFrom: { $lte: new Date() }, validUntil: { $gt: new Date() } }).select("+publicKeyPem").lean(),
  ]);
  if (!source || source.status !== "approved" || !target || target.status !== "approved" || !key) throw Object.assign(new Error("Participant or signing key is not trusted"), { code: "SENDER_OR_KEY_NOT_TRUSTED" });
  const signed = { eventId: input.eventId, eventType: input.eventType, schemaVersion: input.schemaVersion, sourceParticipantId: input.sourceParticipantId, targetParticipantId: input.targetParticipantId, correlationId: input.correlationId, idempotencyKey: input.idempotencyKey, payload: input.payload, digest: input.digest, keyId: input.keyId, expiresAt: input.expiresAt.toISOString() };
  if (!verifyFederationSignature(key.publicKeyPem, signed, input.signature)) throw Object.assign(new Error("Invalid federation signature"), { code: "INVALID_SIGNATURE" });
  const prior = await FederationDelivery.findOne({ sourceParticipantId: input.sourceParticipantId, idempotencyKey: input.idempotencyKey }).select("eventId status").lean();
  if (prior) return { duplicate: true, eventId: prior.eventId, status: prior.status };
  const saved = await FederationDelivery.create({ ...input, payload: input.payload, status: "pending", history: [{ at: new Date(), status: "pending" }] });
  return { duplicate: false, eventId: saved.eventId, status: saved.status };
}

/** Classify a failed delivery for bounded retry. This schedules work; it does not claim transport occurred. */
export async function recordFederationDeliveryFailure(eventId: string, failureCode: string, retryable: boolean) {
  const event = await FederationDelivery.findOne({ eventId });
  if (!event || ["acknowledged", "rejected", "expired", "dead_lettered"].includes(event.status)) return null;
  const attempts = event.attempts + 1;
  const expired = event.expiresAt <= new Date();
  const dead = !retryable || attempts >= event.maxAttempts || expired;
  const delayMs = Math.min(60 * 60 * 1000, 1000 * (2 ** Math.min(attempts, 12)));
  event.attempts = attempts;
  event.lastFailureCode = failureCode.slice(0, 120);
  event.status = dead ? (expired ? "expired" : "dead_lettered") : "failed";
  event.nextAttemptAt = dead ? event.nextAttemptAt : new Date(Date.now() + delayMs);
  event.history.push({ at: new Date(), status: event.status, code: event.lastFailureCode } as any);
  await event.save();
  return { eventId, status: event.status, attempts, nextAttemptAt: event.nextAttemptAt };
}
