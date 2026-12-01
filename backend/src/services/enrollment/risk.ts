/**
 * Device identity risk engine.
 *
 * Classifies evidence-backed signals into risk events and applies proportionate,
 * pre-approved enforcement. Design rules (spec §10):
 *  - Suspicious identity changes are distinguished from proven cloning. No event type
 *    asserts that a device IS cloned; explanations say what was observed.
 *  - IP / SIM / Wi-Fi / ordinary setting changes are informational only and never block.
 *  - Permission denial is not a risk signal (there is deliberately no such event type).
 *  - Automatic credential revocation (critical) requires a HIGH-confidence signal; lower
 *    confidence critical signals are downgraded to restrictions pending human review.
 *  - Repeated signals are de-duplicated per (type, subject, window).
 */
import { AppError } from "../../utils/AppError.js";
import { appendEvent, audit, newId, type Actor, type EnrollmentDeps } from "./context.js";
import { DuplicateKeyError } from "./store.js";
import type { RiskCategory, RiskEventDoc } from "./types.js";

export type RiskSignalType =
  | "installation_key_reuse"
  | "installation_identifier_misuse"
  | "attestation_invalid"
  | "attestation_replay"
  | "attestation_app_unrecognized"
  | "attestation_expired"
  | "app_attest_counter_regression"
  | "repeated_signature_failures"
  | "conflicting_identifier_evidence"
  | "identifier_claimed_by_other_account"
  | "unexpected_device_reassignment"
  | "simultaneous_installations"
  | "enterprise_management_removed"
  | "unexpected_identity_change"
  | "network_context_change";

interface Rule {
  category: RiskCategory;
  score: number;
  confidence: "low" | "medium" | "high";
  response: string;
}

export const RISK_RULES: Record<RiskSignalType, Rule> = {
  installation_key_reuse: { category: "critical", score: 90, confidence: "high", response: "Reject the duplicate key, revoke the affected installation credentials and investigate." },
  app_attest_counter_regression: { category: "critical", score: 90, confidence: "high", response: "Revoke installation credentials; App Attest counter went backwards which indicates a replayed or copied key." },
  attestation_replay: { category: "high", score: 75, confidence: "high", response: "Require stronger authentication and a fresh attestation before sensitive actions." },
  attestation_app_unrecognized: { category: "high", score: 70, confidence: "medium", response: "Require stronger authentication; the app binary or signing certificate was not recognised." },
  attestation_invalid: { category: "high", score: 65, confidence: "medium", response: "Require stronger authentication and restrict sensitive actions until integrity is re-verified." },
  // Medium, not high: the presenter does not hold the installation key, so restricting the
  // legitimate installation would let anyone who learns an identifier grief its owner.
  installation_identifier_misuse: { category: "medium", score: 40, confidence: "low", response: "Monitor; an installation identifier was presented by a different account without the installation key." },
  repeated_signature_failures: { category: "high", score: 60, confidence: "medium", response: "Require stronger authentication before further sensitive actions from this installation." },
  enterprise_management_removed: { category: "high", score: 60, confidence: "high", response: "Notify the organisation administrator and mark the device non-compliant." },
  conflicting_identifier_evidence: { category: "medium", score: 45, confidence: "medium", response: "Request additional ownership verification (purchase receipt or carrier evidence)." },
  identifier_claimed_by_other_account: { category: "medium", score: 40, confidence: "low", response: "Request additional verification; route through the ownership claim workflow." },
  unexpected_device_reassignment: { category: "medium", score: 40, confidence: "medium", response: "Request additional verification of the new assignment." },
  simultaneous_installations: { category: "low", score: 25, confidence: "low", response: "Monitor; confirm the user recognises all active installations." },
  unexpected_identity_change: { category: "medium", score: 40, confidence: "low", response: "Request additional verification of the device identity." },
  attestation_expired: { category: "low", score: 15, confidence: "high", response: "Request a fresh attestation at the next opportunity." },
  network_context_change: { category: "informational", score: 0, confidence: "low", response: "Record only. Network changes are normal and never block access." },
};

export interface RiskSignal {
  type: RiskSignalType;
  evidenceSource: string;
  explanation: string;
  userId?: string;
  deviceId?: string;
  installationId?: string;
  organizationId?: string;
  /** Optional de-duplication key; same key within the same UTC day produces one event. */
  dedupeOn?: string;
}

export interface RiskOutcome { event: RiskEventDoc; created: boolean }

async function applyEnforcement(deps: EnrollmentDeps, signal: RiskSignal, rule: Rule): Promise<string[]> {
  const applied: string[] = [];
  const now = deps.clock();
  if (!signal.installationId) return applied;
  if (rule.category === "critical" && rule.confidence === "high") {
    const updated = await deps.installations.findOneAndUpdate(
      { _id: signal.installationId, status: { $in: ["pending_key", "active", "suspended"] } },
      {
        $set: {
          status: "compromised",
          revokedAt: now,
          revokedBy: "risk_engine",
          revocationReason: `risk:${signal.type}`,
          "restrictions.sensitiveActionsBlocked": true,
          "restrictions.reason": signal.type,
          "restrictions.setAt": now,
          updatedAt: now,
        },
      },
    );
    if (updated) {
      await deps.installations.findOneAndUpdate({ _id: signal.installationId }, {
        $set: { keys: updated.keys.map((key) => (key.status === "revoked" ? key : { ...key, status: "revoked" as const, revokedAt: now, revocationReason: `risk:${signal.type}` })) },
      });
      await deps.enrollments.updateMany({ installationId: signal.installationId, status: { $in: ["in_progress", "completed"] } }, { $set: { status: "suspended", updatedAt: now } });
      applied.push("installation_credentials_revoked");
    }
  } else if (rule.category === "critical" || rule.category === "high") {
    await deps.installations.findOneAndUpdate({ _id: signal.installationId }, {
      $set: {
        "restrictions.sensitiveActionsBlocked": true,
        "restrictions.stepUpRequired": true,
        "restrictions.reason": signal.type,
        "restrictions.setAt": now,
        updatedAt: now,
      },
    });
    applied.push("sensitive_actions_restricted", "step_up_required");
  } else if (rule.category === "medium") {
    applied.push("additional_verification_requested");
  }
  return applied;
}

export async function raiseRiskSignal(deps: EnrollmentDeps, signal: RiskSignal, actor?: Actor): Promise<RiskOutcome> {
  const rule = RISK_RULES[signal.type];
  if (!rule) throw new AppError("Unknown risk signal", 500, "RISK_SIGNAL_UNKNOWN");
  const now = deps.clock();
  const day = now.toISOString().slice(0, 10);
  const dedupeKey = signal.dedupeOn ? `${signal.type}:${signal.dedupeOn}:${day}` : undefined;
  if (dedupeKey) {
    const existing = await deps.riskEvents.findOne({ dedupeKey });
    if (existing) return { event: existing, created: false };
  }
  const subject = signal.installationId ?? signal.deviceId ?? signal.userId ?? "unknown";
  const auditRef = await audit(deps, actor ?? { userId: "system:risk_engine", role: "system" }, `device_risk.${signal.type}`, subject, {
    category: rule.category, evidenceSource: signal.evidenceSource,
  });
  const enforcementApplied = await applyEnforcement(deps, signal, rule);
  const event: RiskEventDoc = {
    _id: newId(),
    userId: signal.userId,
    deviceId: signal.deviceId,
    installationId: signal.installationId,
    organizationId: signal.organizationId,
    type: signal.type,
    evidenceSource: signal.evidenceSource,
    occurredAt: now,
    category: rule.category,
    score: rule.score,
    explanation: signal.explanation,
    confidence: rule.confidence,
    recommendedResponse: rule.response,
    enforcementApplied,
    resolutionState: "open",
    auditRef,
    dedupeKey,
  };
  try {
    await deps.riskEvents.insertOne(event);
  } catch (error) {
    if (error instanceof DuplicateKeyError && dedupeKey) {
      const existing = await deps.riskEvents.findOne({ dedupeKey });
      if (existing) return { event: existing, created: false };
    }
    throw error;
  }
  if (signal.installationId) {
    await appendEvent(deps, {
      installationId: signal.installationId, type: "risk_event_recorded", actorId: "system:risk_engine", userId: signal.userId,
      organizationId: signal.organizationId, data: { riskEventId: event._id, type: signal.type, category: rule.category, enforcementApplied },
    });
  }
  if (signal.userId && (rule.category === "critical" || rule.category === "high")) {
    await deps.notifications.notify({
      userId: signal.userId,
      type: "device_security_alert",
      title: rule.category === "critical" ? "Device credentials revoked for your protection" : "Additional verification required",
      body: rule.response,
      data: { riskEventId: event._id },
    }).catch(() => undefined); // notification failure must never undo recorded evidence
  }
  return { event, created: true };
}

export async function resolveRiskEvent(deps: EnrollmentDeps, actor: Actor, input: {
  eventId: string; resolution: "acknowledged" | "resolved_benign" | "resolved_confirmed" | "dismissed"; note: string; scopeUserId?: string; scopeOrganizationId?: string;
}): Promise<RiskEventDoc> {
  const filter: Record<string, unknown> = { _id: input.eventId };
  if (input.scopeUserId) filter.userId = input.scopeUserId;
  if (input.scopeOrganizationId) filter.organizationId = input.scopeOrganizationId;
  const current = await deps.riskEvents.findOne(filter);
  if (!current) throw AppError.notFound("Security event not found");
  if (["resolved_benign", "resolved_confirmed", "dismissed"].includes(current.resolutionState)) {
    throw new AppError("This security event is already resolved", 409, "RISK_EVENT_ALREADY_RESOLVED");
  }
  // Owners may only acknowledge; resolution decisions about evidence belong to reviewers.
  if (input.scopeUserId && input.resolution !== "acknowledged") throw AppError.forbidden("Only an authorised reviewer can resolve security events");
  const now = deps.clock();
  const updated = await deps.riskEvents.findOneAndUpdate(
    { _id: current._id, resolutionState: current.resolutionState },
    { $set: { resolutionState: input.resolution, resolvedBy: actor.userId, resolvedAt: now, resolutionNote: input.note } },
  );
  if (!updated) throw new AppError("The security event changed while being resolved; reload and retry", 409, "RISK_EVENT_CONFLICT");
  await audit(deps, actor, "device_risk.resolution", current._id, { from: current.resolutionState, to: input.resolution });

  // Lift restrictions only if the installation has no other open high/critical events.
  if (current.installationId && ["resolved_benign", "dismissed"].includes(input.resolution)) {
    const stillOpen = await deps.riskEvents.countDocuments({
      installationId: current.installationId, resolutionState: { $in: ["open", "acknowledged"] }, category: { $in: ["high", "critical"] },
    });
    if (stillOpen === 0) {
      await deps.installations.findOneAndUpdate({ _id: current.installationId, status: "active" }, {
        $set: { "restrictions.sensitiveActionsBlocked": false, "restrictions.stepUpRequired": false, updatedAt: now },
        $unset: { "restrictions.reason": 1, "restrictions.setAt": 1 },
      });
    }
  }
  if (current.installationId) {
    await appendEvent(deps, { installationId: current.installationId, type: "risk_event_resolved", actorId: actor.userId, data: { riskEventId: current._id, resolution: input.resolution } });
  }
  return updated;
}
