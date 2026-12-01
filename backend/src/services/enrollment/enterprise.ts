/**
 * E5 — Enterprise-managed enrollment.
 *
 * Separation of concepts (spec §1, §3E):
 *  - Physical device identity → canonical `devices` record (unchanged registry).
 *  - Personal ownership       → Device.owner (never set to, or taken by, the organisation).
 *  - Organisation ownership   → AssignmentDoc.ownershipDeclaration ("organization_owned").
 *  - Management authority     → AssignmentDoc.managementChannel + signed management evidence.
 *  - Installation identity    → the assigned user's SIMTRACE installation (accepts assignment).
 *
 * L4 requires management evidence from a configured, signature-verified MDM/EMM integration.
 * Administrator declarations are recorded but never satisfy L4 on their own.
 */
import crypto from "node:crypto";
import { Types } from "mongoose";
import { AppError } from "../../utils/AppError.js";
import { hashDeviceIdentifier, hashTypedDeviceIdentifier, isValidDeviceIdentifier, maskDeviceIdentifier, normalizeDeviceIdentifier } from "../deviceIdentifier.service.js";
import { appendEvent, audit, newId, type Actor, type EnrollmentDeps } from "./context.js";
import { raiseRiskSignal } from "./risk.js";
import { DuplicateKeyError } from "./store.js";
import type {
  AssignmentDoc, AssignmentStatus, EnrollmentDoc, InstallationDoc, ManagementChannel, ManagementEvidenceDoc, OwnershipDeclaration, PolicyDoc,
} from "./types.js";

export const ORG_ADMIN_ROLES = ["owner", "institution_admin", "security_admin"];
export const ORG_DEVICE_PERMISSION = "enterprise_devices:manage";

const CHANNEL_RULES: Record<ManagementChannel, { platform: "android" | "ios"; declarations: OwnershipDeclaration[] }> = {
  android_enterprise_fully_managed: { platform: "android", declarations: ["organization_owned", "third_party_leased"] },
  android_enterprise_corporate_work_profile: { platform: "android", declarations: ["organization_owned", "third_party_leased"] },
  android_enterprise_work_profile: { platform: "android", declarations: ["employee_owned"] },
  apple_ade_supervised: { platform: "ios", declarations: ["organization_owned", "third_party_leased"] },
  apple_mdm_device_enrollment: { platform: "ios", declarations: ["organization_owned", "third_party_leased"] },
  apple_mdm_user_enrollment: { platform: "ios", declarations: ["employee_owned"] },
};

const chainId = (assignmentId: string) => `assignment:${assignmentId}`;

// ── Authorisation ───────────────────────────────────────────────────────────

export async function requireOrganizationAdmin(deps: EnrollmentDeps, actor: Actor, organizationId: string) {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(organizationId)) throw AppError.notFound("Organisation not found");
  const membership = await deps.organizations.getMembership(organizationId, actor.userId);
  const organization = await deps.organizations.getOrganization(organizationId);
  // Non-members get 404 so organisation existence is not disclosed.
  if (!organization || !membership || membership.status !== "active") throw AppError.notFound("Organisation not found");
  if (!organization.verified) throw new AppError("This organisation has not completed identity verification and cannot enroll managed devices.", 403, "ORGANIZATION_NOT_VERIFIED");
  if (!organization.active) throw new AppError("This organisation is not active.", 403, "ORGANIZATION_INACTIVE");
  if (!ORG_ADMIN_ROLES.includes(membership.role) && !membership.permissions.includes(ORG_DEVICE_PERMISSION)) {
    throw AppError.forbidden("An organisation device administrator role is required.");
  }
  return { organization, membership };
}

async function requireActiveMember(deps: EnrollmentDeps, organizationId: string, userId: string): Promise<void> {
  const membership = await deps.organizations.getMembership(organizationId, userId);
  if (!membership || membership.status !== "active") throw AppError.badRequest("The assignee must be an active member of this organisation.");
}

// ── Policy ──────────────────────────────────────────────────────────────────

export async function upsertPolicy(deps: EnrollmentDeps, actor: Actor, organizationId: string, input: {
  minAppVersion?: string; minOsVersion?: { android?: string; ios?: string }; requireIntegrity: boolean; allowedChannels: ManagementChannel[];
}) {
  await requireOrganizationAdmin(deps, actor, organizationId);
  const now = deps.clock();
  const existing = await deps.policies.findOne({ _id: organizationId });
  const next: PolicyDoc = {
    _id: organizationId, organizationId, version: (existing?.version ?? 0) + 1,
    minAppVersion: input.minAppVersion, minOsVersion: input.minOsVersion ?? {}, requireIntegrity: input.requireIntegrity,
    allowedChannels: [...new Set(input.allowedChannels)], exceptions: existing?.exceptions ?? [], updatedBy: actor.userId, updatedAt: now,
  };
  if (existing) await deps.policies.findOneAndUpdate({ _id: organizationId, version: existing.version }, { $set: next as any });
  else await deps.policies.insertOne(next);
  await audit(deps, actor, "enterprise_policy.updated", organizationId, { version: next.version, allowedChannels: next.allowedChannels, requireIntegrity: next.requireIntegrity });
  return next;
}

export async function addPolicyException(deps: EnrollmentDeps, actor: Actor, organizationId: string, input: { deviceId: string; rule: string; reason: string; expiresAt: Date }) {
  await requireOrganizationAdmin(deps, actor, organizationId);
  const policy = await deps.policies.findOne({ _id: organizationId });
  if (!policy) throw new AppError("Configure an enrollment policy first.", 409, "ENTERPRISE_POLICY_REQUIRED");
  const now = deps.clock();
  if (input.expiresAt <= now || input.expiresAt.getTime() - now.getTime() > 90 * 24 * 3600 * 1000) throw AppError.badRequest("Security exceptions must expire within 90 days.");
  const assignment = await deps.assignments.findOne({ organizationId, deviceId: input.deviceId, isCurrent: true });
  if (!assignment) throw AppError.notFound("Managed device not found");
  const exception = { id: newId(), deviceId: input.deviceId, rule: input.rule, reason: input.reason, approvedBy: actor.userId, expiresAt: input.expiresAt };
  await deps.policies.findOneAndUpdate({ _id: organizationId }, { $push: { exceptions: exception }, $set: { updatedAt: now, updatedBy: actor.userId } });
  await audit(deps, actor, "enterprise_policy.exception_added", organizationId, { deviceId: input.deviceId, rule: input.rule, expiresAt: input.expiresAt });
  return exception;
}

// ── Enrollment ──────────────────────────────────────────────────────────────

export async function enrollManagedDevice(deps: EnrollmentDeps, actor: Actor, organizationId: string, input: {
  imei: string; ownershipDeclaration: OwnershipDeclaration; managementChannel: ManagementChannel; assignedUserId?: string;
  make?: string; model?: string; deviceName?: string; idempotencyKey: string;
}) {
  await requireOrganizationAdmin(deps, actor, organizationId);
  const policy = await deps.policies.findOne({ _id: organizationId });
  if (!policy) throw new AppError("Configure an enrollment policy before enrolling devices.", 409, "ENTERPRISE_POLICY_REQUIRED");
  if (!policy.allowedChannels.includes(input.managementChannel)) throw new AppError("This management channel is not approved by the organisation policy.", 403, "ENTERPRISE_CHANNEL_NOT_APPROVED");
  const rule = CHANNEL_RULES[input.managementChannel];
  if (!rule.declarations.includes(input.ownershipDeclaration)) {
    throw AppError.badRequest(`The ${input.managementChannel} channel cannot be used for ${input.ownershipDeclaration.replace(/_/g, " ")} devices.`);
  }
  if (input.ownershipDeclaration === "employee_owned" && !input.assignedUserId) throw AppError.badRequest("Employee-owned devices must be assigned to the owning employee.");
  if (input.assignedUserId) await requireActiveMember(deps, organizationId, input.assignedUserId);

  const prior = await deps.assignments.findOne({ organizationId, "history.note": `idempotency:${input.idempotencyKey}` });
  if (prior) return serializeAssignment(prior);

  const imei = normalizeDeviceIdentifier(String(input.imei ?? ""));
  if (!/^\d{15}$/.test(imei) || !isValidDeviceIdentifier(imei)) throw new AppError("Enter a valid 15-digit IMEI (Luhn check digit).", 400, "IDENTIFIER_FORMAT_INVALID");
  const existing = await deps.devices.findByIdentifierHash(hashDeviceIdentifier(imei));
  const conflict = async (explanation: string) => {
    await raiseRiskSignal(deps, {
      type: "identifier_claimed_by_other_account", evidenceSource: "enterprise_enrollment", explanation,
      deviceId: existing?.id, organizationId, dedupeOn: `${organizationId}:${existing?.id ?? imei.slice(-4)}`,
    }, actor);
    // Same response regardless of the reason: no disclosure of other owners or organisations.
    return new AppError("This device cannot be enrolled by this organisation. Resolve ownership first (ownership transfer or claim).", 409, "ENTERPRISE_DEVICE_CONFLICT");
  };

  let deviceId: string;
  if (input.ownershipDeclaration === "employee_owned") {
    if (!existing) throw new AppError("The employee must first register this personal device in their own SIMTRACE account.", 409, "EMPLOYEE_DEVICE_NOT_REGISTERED");
    if (existing.ownerId !== input.assignedUserId) throw await conflict("An organisation attempted to enroll a personal device that is not owned by the declared employee.");
    deviceId = existing.id;
  } else if (existing) {
    if (existing.ownerId) throw await conflict("An organisation declared organisational ownership of a device that is personally registered to an account.");
    deviceId = existing.id;
  } else {
    const created = await deps.devices.register({
      imei, ownerId: null, actorId: actor.userId, make: input.make, model: input.model, deviceName: input.deviceName,
      source: "admin", method: "enterprise_enrollment_organization_declared",
    });
    deviceId = created.id;
  }
  const current = await deps.assignments.findOne({ deviceId, isCurrent: true });
  if (current) throw current.organizationId === organizationId
    ? new AppError("This device already has a current assignment in your organisation.", 409, "DEVICE_ALREADY_ASSIGNED")
    : await conflict("A device currently managed by another organisation was presented for enterprise enrollment.");

  const now = deps.clock();
  const assignment: AssignmentDoc = {
    _id: newId(), organizationId, deviceId, ownershipDeclaration: input.ownershipDeclaration, managementChannel: input.managementChannel,
    assignedUserId: input.assignedUserId, assignmentStart: now, status: "pending_management", isCurrent: true,
    history: [{ action: "enrolled", at: now, actorId: actor.userId, toUserId: input.assignedUserId, toStatus: "pending_management", note: `idempotency:${input.idempotencyKey}` }],
    createdBy: actor.userId, createdAt: now, updatedAt: now,
  };
  try {
    await deps.assignments.insertOne(assignment);
  } catch (error) {
    if (error instanceof DuplicateKeyError) throw new AppError("This device already has a current assignment.", 409, "DEVICE_ALREADY_ASSIGNED");
    throw error;
  }
  await deps.identifierObservations.insertOne({
    _id: new Types.ObjectId().toHexString(), observationRef: `OBS-ENT-${now.getTime().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
    deviceId, identifierType: "imei1", identifierHash: hashTypedDeviceIdentifier("imei1", imei), maskedValue: maskDeviceIdentifier(imei),
    captureMethod: "organization_import", captureSource: "enterprise_admin_enrollment", actorId: actor.userId, organizationId,
    provenanceAuthority: "user_supplied", capturedAt: now, receivedAt: now, validation: "valid", verificationStatus: existing ? "matched" : "unresolved",
    conflictDeviceIds: [], idempotencyKey: `enterprise:${input.idempotencyKey}`,
  });
  await appendEvent(deps, { installationId: chainId(assignment._id), organizationId, type: "enterprise_device_enrolled", actorId: actor.userId, data: { deviceId, ownershipDeclaration: input.ownershipDeclaration, managementChannel: input.managementChannel } });
  await audit(deps, actor, "enterprise_device.enrolled", assignment._id, { organizationId, deviceId, ownershipDeclaration: input.ownershipDeclaration, managementChannel: input.managementChannel });
  return serializeAssignment(assignment);
}

/** The assigned user binds their SIMTRACE installation to the managed-device assignment (enterprise track). */
export async function acceptAssignment(deps: EnrollmentDeps, actor: Actor, installation: InstallationDoc, assignmentId: string) {
  const assignment = await deps.assignments.findOne({ _id: assignmentId, isCurrent: true });
  if (!assignment || assignment.assignedUserId !== actor.userId) throw AppError.notFound("Assignment not found");
  if (!["pending_management", "active"].includes(assignment.status)) throw new AppError("This assignment is not open for acceptance.", 409, "ASSIGNMENT_NOT_ACCEPTABLE");
  const rule = CHANNEL_RULES[assignment.managementChannel];
  if (installation.platform !== rule.platform) throw new AppError(`This managed device must be enrolled from the ${rule.platform} SIMTRACE app.`, 422, "ENTERPRISE_PLATFORM_MISMATCH");
  if (installation.deviceId && installation.deviceId !== assignment.deviceId) throw new AppError("This installation is linked to a different device.", 409, "INSTALLATION_DEVICE_ALREADY_LINKED");
  const now = deps.clock();
  const existing = await deps.enrollments.findOne({ installationId: installation._id, track: "enterprise" });
  let enrollment: EnrollmentDoc;
  if (existing && existing.status !== "revoked") {
    if (existing.assignmentId !== assignment._id) throw new AppError("This installation already has an enterprise enrollment.", 409, "ENTERPRISE_ENROLLMENT_EXISTS");
    enrollment = existing;
  } else if (existing) {
    enrollment = (await deps.enrollments.findOneAndUpdate({ _id: existing._id }, {
      $set: { status: "in_progress", organizationId: assignment.organizationId, assignmentId: assignment._id, deviceId: assignment.deviceId, level: "L0", levelComputedAt: now, updatedAt: now },
    }))!;
  } else {
    enrollment = {
      _id: newId(), userId: actor.userId, installationId: installation._id, deviceId: assignment.deviceId, track: "enterprise", level: "L0", levelComputedAt: now,
      status: "in_progress", organizationId: assignment.organizationId, assignmentId: assignment._id, levelHistory: [], createdAt: now, updatedAt: now,
    };
    await deps.enrollments.insertOne(enrollment);
  }
  await deps.installations.findOneAndUpdate({ _id: installation._id }, { $set: { deviceId: assignment.deviceId, updatedAt: now } });
  await deps.assignments.findOneAndUpdate({ _id: assignment._id }, {
    $set: { enrollmentId: enrollment._id, installationId: installation._id, updatedAt: now },
    $push: { history: { action: "assignee_accepted", at: now, actorId: actor.userId, toUserId: actor.userId } },
  });
  await appendEvent(deps, { installationId: installation._id, enrollmentId: enrollment._id, organizationId: assignment.organizationId, type: "enterprise_assignment_accepted", actorId: actor.userId, userId: actor.userId, data: { assignmentId: assignment._id } });
  await audit(deps, actor, "enterprise_device.assignment_accepted", assignment._id, { installationId: installation._id });
  return enrollment;
}

// ── Management evidence ─────────────────────────────────────────────────────

export function signManagementWebhook(secret: string, timestamp: string, rawBody: Buffer): string {
  return crypto.createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest("hex");
}

export async function ingestSignedManagementEvidence(deps: EnrollmentDeps, input: { providerId: string; timestamp?: string; signature?: string; rawBody?: Buffer }) {
  const secret = deps.config.managementWebhookSecrets[input.providerId];
  if (!secret) throw new AppError("This management provider integration is not configured.", 503, "MANAGEMENT_PROVIDER_NOT_CONFIGURED");
  const now = deps.clock();
  if (!input.timestamp || !/^\d{13}$/.test(input.timestamp) || Math.abs(now.getTime() - Number(input.timestamp)) > deps.config.clockSkewSeconds * 1000) {
    throw new AppError("Management evidence timestamp outside the accepted window.", 401, "MANAGEMENT_SIGNATURE_INVALID");
  }
  const expected = signManagementWebhook(secret, input.timestamp, input.rawBody ?? Buffer.alloc(0));
  if (!input.signature || !/^[a-f0-9]{64}$/.test(input.signature) || !crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(input.signature, "hex"))) {
    throw new AppError("Management evidence signature invalid.", 401, "MANAGEMENT_SIGNATURE_INVALID");
  }
  let body: any;
  try { body = JSON.parse((input.rawBody ?? Buffer.alloc(0)).toString("utf8")); } catch { throw AppError.badRequest("Malformed management evidence payload"); }
  const eventId = String(body?.eventId ?? "");
  if (!/^[A-Za-z0-9_.:-]{6,120}$/.test(eventId)) throw AppError.badRequest("eventId is required");
  const evidenceId = `${input.providerId}:${eventId}`;
  if (await deps.managementEvidence.findOne({ _id: evidenceId })) return { accepted: true, duplicate: true };
  const assignment = await deps.assignments.findOne({ _id: String(body.assignmentId ?? ""), organizationId: String(body.organizationId ?? ""), isCurrent: true });
  if (!assignment) throw AppError.notFound("Assignment not found");
  if (body.channel !== assignment.managementChannel) throw AppError.badRequest("Management channel does not match the assignment");
  const observedAt = new Date(body.observedAt);
  if (Number.isNaN(observedAt.getTime()) || observedAt.getTime() > now.getTime() + 60_000) throw AppError.badRequest("observedAt is invalid");
  const evidence: ManagementEvidenceDoc = {
    _id: evidenceId, organizationId: assignment.organizationId, deviceId: assignment.deviceId, assignmentId: assignment._id, channel: assignment.managementChannel,
    source: "signed_provider_webhook", providerId: input.providerId, signatureVerified: true, managed: body.managed === true,
    complianceState: ["compliant", "non_compliant"].includes(body.complianceState) ? body.complianceState : "unknown",
    externalDeviceRefHash: typeof body.externalDeviceRef === "string" ? crypto.createHash("sha256").update(body.externalDeviceRef).digest("hex") : undefined,
    observedAt, receivedAt: now, expiresAt: new Date(observedAt.getTime() + deps.config.managementEvidenceValiditySeconds * 1000),
  };
  try { await deps.managementEvidence.insertOne(evidence); } catch (error) {
    if (error instanceof DuplicateKeyError) return { accepted: true, duplicate: true };
    throw error;
  }
  const system: Actor = { userId: `system:mdm:${input.providerId}`, role: "system" };
  if (evidence.managed && assignment.status === "pending_management") {
    await deps.assignments.findOneAndUpdate({ _id: assignment._id, status: "pending_management" }, {
      $set: { status: "active", updatedAt: now }, $push: { history: { action: "management_confirmed", at: now, actorId: system.userId, fromStatus: "pending_management", toStatus: "active" } },
    });
  }
  if (!evidence.managed && assignment.status === "active") {
    await raiseRiskSignal(deps, {
      type: "enterprise_management_removed", evidenceSource: `mdm:${input.providerId}`,
      explanation: "The management provider reports that this device is no longer managed.",
      deviceId: assignment.deviceId, organizationId: assignment.organizationId, installationId: assignment.installationId, userId: assignment.assignedUserId,
      dedupeOn: assignment._id,
    }, system);
  }
  await appendEvent(deps, { installationId: chainId(assignment._id), organizationId: assignment.organizationId, type: "management_evidence_received", actorId: system.userId, data: { evidenceId, managed: evidence.managed, complianceState: evidence.complianceState } });
  await audit(deps, system, "enterprise_device.management_evidence", assignment._id, { providerId: input.providerId, managed: evidence.managed, complianceState: evidence.complianceState });
  if (assignment.enrollmentId) {
    const { recomputeLevel } = await import("./enrollment.service.js");
    await recomputeLevel(deps, assignment.enrollmentId, "management_evidence_received");
  }
  return { accepted: true, duplicate: false };
}

export async function recordAdministratorDeclaration(deps: EnrollmentDeps, actor: Actor, organizationId: string, assignmentId: string, input: { managed: boolean; complianceState: "compliant" | "non_compliant" | "unknown" }) {
  await requireOrganizationAdmin(deps, actor, organizationId);
  const assignment = await deps.assignments.findOne({ _id: assignmentId, organizationId, isCurrent: true });
  if (!assignment) throw AppError.notFound("Managed device not found");
  const now = deps.clock();
  const evidence: ManagementEvidenceDoc = {
    _id: newId(), organizationId, deviceId: assignment.deviceId, assignmentId, channel: assignment.managementChannel, source: "administrator_declaration",
    signatureVerified: false, managed: input.managed, complianceState: input.complianceState, observedAt: now, receivedAt: now,
    expiresAt: new Date(now.getTime() + deps.config.managementEvidenceValiditySeconds * 1000),
  };
  await deps.managementEvidence.insertOne(evidence);
  await audit(deps, actor, "enterprise_device.admin_declaration", assignmentId, { managed: input.managed, complianceState: input.complianceState });
  return { recorded: true, satisfiesL4: false, note: "Administrator declarations are recorded for audit but do not satisfy L4; connect a signed MDM/EMM integration." };
}

// ── Lifecycle ───────────────────────────────────────────────────────────────

const TRANSITIONS: Record<string, { from: AssignmentStatus[]; to: AssignmentStatus; ends: boolean }> = {
  return: { from: ["pending_management", "active", "lost", "stolen"], to: "returned", ends: false },
  mark_lost: { from: ["pending_management", "active", "returned"], to: "lost", ends: false },
  mark_stolen: { from: ["pending_management", "active", "returned", "lost"], to: "stolen", ends: false },
  mark_found: { from: ["lost", "stolen"], to: "returned", ends: false },
  decommission: { from: ["pending_management", "active", "returned", "lost", "stolen"], to: "decommissioned", ends: true },
  revoke_management: { from: ["pending_management", "active", "returned", "lost", "stolen"], to: "management_revoked", ends: true },
};

async function revokeEnterpriseEnrollments(deps: EnrollmentDeps, assignmentId: string, now: Date) {
  // Only the enterprise-track enrollment is revoked. The user's installation and any
  // consumer-track enrollment and personal ownership remain untouched.
  await deps.enrollments.updateMany({ assignmentId, track: "enterprise", status: { $ne: "revoked" } }, { $set: { status: "revoked", level: "L0", levelComputedAt: now, updatedAt: now } });
}

export async function transitionAssignment(deps: EnrollmentDeps, actor: Actor, organizationId: string, assignmentId: string, action: keyof typeof TRANSITIONS, note?: string) {
  await requireOrganizationAdmin(deps, actor, organizationId);
  const transition = TRANSITIONS[action];
  if (!transition) throw AppError.badRequest("Unknown lifecycle action");
  const assignment = await deps.assignments.findOne({ _id: assignmentId, organizationId, isCurrent: true });
  if (!assignment) throw AppError.notFound("Managed device not found");
  if (!transition.from.includes(assignment.status)) throw new AppError(`Cannot ${action.replace(/_/g, " ")} a device in status ${assignment.status}.`, 409, "ASSIGNMENT_TRANSITION_INVALID");
  const now = deps.clock();
  const set: Record<string, unknown> = { status: transition.to, updatedAt: now };
  if (transition.ends) { set.isCurrent = false; set.assignmentEnd = now; }
  const updated = await deps.assignments.findOneAndUpdate({ _id: assignment._id, status: assignment.status }, {
    $set: set, ...(action === "return" ? { $unset: { assignedUserId: 1 as const } } : {}),
    $push: { history: { action, at: now, actorId: actor.userId, fromStatus: assignment.status, toStatus: transition.to, fromUserId: assignment.assignedUserId, note } },
  });
  if (!updated) throw new AppError("The assignment changed; reload and retry.", 409, "ASSIGNMENT_CONFLICT");
  if (transition.ends || action === "return") await revokeEnterpriseEnrollments(deps, assignment._id, now);
  if ((action === "mark_lost" || action === "mark_stolen") && assignment.assignedUserId) {
    await deps.notifications.notify({ userId: assignment.assignedUserId, type: "enterprise_device_status", title: `Managed device marked ${transition.to}`, body: "Your organisation updated the status of a managed device assigned to you.", data: { assignmentId } }).catch(() => undefined);
  }
  await appendEvent(deps, { installationId: chainId(assignment._id), organizationId, type: `enterprise_assignment_${action}`, actorId: actor.userId, data: { from: assignment.status, to: transition.to } });
  await audit(deps, actor, `enterprise_device.${action}`, assignment._id, { organizationId, from: assignment.status, to: transition.to });
  return serializeAssignment(updated);
}

export async function reassignDevice(deps: EnrollmentDeps, actor: Actor, organizationId: string, assignmentId: string, input: { toUserId: string; note?: string }) {
  await requireOrganizationAdmin(deps, actor, organizationId);
  const assignment = await deps.assignments.findOne({ _id: assignmentId, organizationId, isCurrent: true });
  if (!assignment) throw AppError.notFound("Managed device not found");
  if (assignment.ownershipDeclaration === "employee_owned") throw new AppError("Employee-owned devices cannot be reassigned to another person.", 409, "ASSIGNMENT_REASSIGNMENT_NOT_ALLOWED");
  if (!["active", "pending_management", "returned"].includes(assignment.status)) throw new AppError(`Cannot reassign a device in status ${assignment.status}.`, 409, "ASSIGNMENT_TRANSITION_INVALID");
  if (assignment.assignedUserId === input.toUserId) throw AppError.badRequest("The device is already assigned to this user.");
  await requireActiveMember(deps, organizationId, input.toUserId);
  const now = deps.clock();
  await revokeEnterpriseEnrollments(deps, assignment._id, now);
  const updated = await deps.assignments.findOneAndUpdate({ _id: assignment._id, assignedUserId: assignment.assignedUserId ?? null }, {
    $set: { assignedUserId: input.toUserId, status: assignment.status === "returned" ? "pending_management" : assignment.status, updatedAt: now },
    $unset: { enrollmentId: 1, installationId: 1 },
    $push: { history: { action: "reassigned", at: now, actorId: actor.userId, fromUserId: assignment.assignedUserId, toUserId: input.toUserId, note: input.note } },
  });
  if (!updated) throw new AppError("The assignment changed; reload and retry.", 409, "ASSIGNMENT_CONFLICT");
  await appendEvent(deps, { installationId: chainId(assignment._id), organizationId, type: "enterprise_assignment_reassigned", actorId: actor.userId, data: { fromUserId: assignment.assignedUserId ?? null, toUserId: input.toUserId } });
  await audit(deps, actor, "enterprise_device.reassigned", assignment._id, { organizationId, fromUserId: assignment.assignedUserId, toUserId: input.toUserId });
  return serializeAssignment(updated);
}

// ── Compliance & L4 evidence ────────────────────────────────────────────────

function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((part) => Number.parseInt(part, 10) || 0);
  const pb = b.split(/[.-]/).map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}

export interface ComplianceCheck { rule: string; passed: boolean; detail: string; viaException?: boolean }

export async function computeCompliance(deps: EnrollmentDeps, assignment: AssignmentDoc) {
  const now = deps.clock();
  const policy = await deps.policies.findOne({ _id: assignment.organizationId });
  const evidence = await deps.managementEvidence.findOne({ assignmentId: assignment._id, source: "signed_provider_webhook", signatureVerified: true }, { sort: { observedAt: -1 } });
  const installation = assignment.installationId ? await deps.installations.findOne({ _id: assignment.installationId }) : null;
  const attestation = assignment.installationId ? await deps.attestations.findOne({ installationId: assignment.installationId, outcome: "verified" }, { sort: { verifiedAt: -1 } }) : null;
  const exceptions = (policy?.exceptions ?? []).filter((item) => item.deviceId === assignment.deviceId && new Date(item.expiresAt) > now);
  const checks: ComplianceCheck[] = [];
  const add = (rule: string, passed: boolean, detail: string) => {
    const exception = !passed && exceptions.find((item) => item.rule === rule);
    checks.push(exception ? { rule, passed: true, viaException: true, detail: `Exception until ${new Date(exception.expiresAt).toISOString()}: ${exception.reason}` } : { rule, passed, detail });
  };
  add("policy_recorded", Boolean(policy), policy ? `Policy v${policy.version}` : "No enrollment policy recorded");
  const evidenceValid = Boolean(evidence && evidence.managed && new Date(evidence.expiresAt) > now);
  add("management_evidence", evidenceValid, evidence ? (evidence.managed ? (new Date(evidence.expiresAt) > now ? "Signed provider evidence is current" : "Provider evidence expired") : "Provider reports the device is unmanaged") : "No signed provider evidence received");
  add("provider_compliance", evidence?.complianceState === "compliant", evidence ? `Provider compliance: ${evidence.complianceState}` : "Unknown");
  add("enrollment_status", Boolean(installation && installation.status === "active"), installation ? `Installation ${installation.status}` : "Assigned user has not enrolled the SIMTRACE app");
  if (policy?.minAppVersion) add("app_version", Boolean(installation && compareVersions(installation.appVersion, policy.minAppVersion) >= 0), installation ? `App ${installation.appVersion} (min ${policy.minAppVersion})` : "Unknown app version");
  const minOs = installation ? policy?.minOsVersion?.[installation.platform as "android" | "ios"] : undefined;
  if (minOs) add("os_version", Boolean(installation?.osVersion && compareVersions(installation.osVersion, minOs) >= 0), `OS ${installation?.osVersion ?? "unknown"} (min ${minOs})`);
  if (policy?.requireIntegrity) add("integrity", Boolean(attestation && attestation.expiresAt && new Date(attestation.expiresAt) > now), attestation ? "Verified platform integrity" : "No current verified attestation");
  const state: "compliant" | "non_compliant" | "unknown" = !evidence && !installation ? "unknown" : checks.every((check) => check.passed) ? "compliant" : "non_compliant";
  return { state, checks, evaluatedAt: now, policyVersion: policy?.version ?? null, lastEvidenceAt: evidence?.observedAt ?? null };
}

export async function evaluateEnterpriseEvidence(deps: EnrollmentDeps, enrollment: EnrollmentDoc) {
  const assignment = enrollment.assignmentId ? await deps.assignments.findOne({ _id: enrollment.assignmentId }) : null;
  const organization = enrollment.organizationId ? await deps.organizations.getOrganization(enrollment.organizationId) : null;
  const admin = assignment ? await deps.organizations.getMembership(assignment.organizationId, assignment.createdBy) : null;
  const policy = assignment ? await deps.policies.findOne({ _id: assignment.organizationId }) : null;
  const compliance = assignment ? await computeCompliance(deps, assignment) : null;
  return {
    organizationVerified: Boolean(organization?.verified && organization.active),
    administratorAuthorized: Boolean(admin && admin.status === "active" && (ORG_ADMIN_ROLES.includes(admin.role) || admin.permissions.includes(ORG_DEVICE_PERMISSION))),
    channelApproved: Boolean(assignment && policy?.allowedChannels.includes(assignment.managementChannel)),
    managementEvidenceValid: Boolean(compliance?.checks.find((check) => check.rule === "management_evidence")?.passed),
    assignmentActive: Boolean(assignment && assignment.isCurrent && assignment.status === "active" && assignment.assignedUserId === enrollment.userId),
    policyRecorded: Boolean(policy),
    compliance: compliance?.state ?? "unknown",
  };
}

export function serializeAssignment(assignment: AssignmentDoc) {
  return {
    assignmentId: assignment._id, organizationId: assignment.organizationId, deviceId: assignment.deviceId,
    ownershipDeclaration: assignment.ownershipDeclaration, managementChannel: assignment.managementChannel, assignedUserId: assignment.assignedUserId,
    assignmentStart: assignment.assignmentStart, assignmentEnd: assignment.assignmentEnd, status: assignment.status, isCurrent: assignment.isCurrent,
    enrolledInstallation: Boolean(assignment.installationId),
    history: assignment.history.map(({ note, ...rest }) => ({ ...rest, note: note?.startsWith("idempotency:") ? undefined : note })),
  };
}

export async function organizationDashboard(deps: EnrollmentDeps, actor: Actor, organizationId: string) {
  const { organization } = await requireOrganizationAdmin(deps, actor, organizationId);
  const assignments = await deps.assignments.find({ organizationId }, { sort: { updatedAt: -1 }, limit: 200 });
  const devices = await Promise.all(assignments.map(async (assignment) => {
    const device = await deps.devices.getById(assignment.deviceId);
    const enrollment = assignment.enrollmentId ? await deps.enrollments.findOne({ _id: assignment.enrollmentId }) : null;
    return {
      ...serializeAssignment(assignment),
      device: device ? { make: device.make, model: device.model, deviceName: device.deviceName, status: device.status } : null,
      level: enrollment?.level ?? "L0",
      compliance: assignment.isCurrent ? await computeCompliance(deps, assignment) : null,
    };
  }));
  const events = await deps.riskEvents.find({ organizationId }, { sort: { occurredAt: -1 }, limit: 50 });
  const policy = await deps.policies.findOne({ _id: organizationId });
  return {
    organization: { id: organization.id, name: organization.name, verified: organization.verified },
    policy,
    managementIntegrations: Object.keys(deps.config.managementWebhookSecrets),
    devices,
    summary: {
      total: devices.length,
      current: devices.filter((d) => d.isCurrent).length,
      compliant: devices.filter((d) => d.compliance?.state === "compliant").length,
      nonCompliant: devices.filter((d) => d.compliance?.state === "non_compliant").length,
      l4: devices.filter((d) => d.level === "L4").length,
    },
    securityEvents: events.map((event) => ({ id: event._id, type: event.type, category: event.category, explanation: event.explanation, resolutionState: event.resolutionState, occurredAt: event.occurredAt, deviceId: event.deviceId })),
  };
}
