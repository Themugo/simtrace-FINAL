import { Router, RequestHandler, Response, NextFunction } from "express";
import { Types } from "mongoose";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { authenticate, AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { Device } from "../models/device.model.js";
import { DeviceDispute } from "../models/deviceDispute.model.js";
import { DeviceEvidence } from "../models/deviceEvidence.model.js";
import { DeviceTransfer } from "../models/deviceTransfer.model.js";
import { LostDeviceReport } from "../models/lostDeviceReport.model.js";
import { AuditLog } from "../models/auditLog.model.js";
import { enqueueNotification } from "../services/notification.service.js";
import { createHash } from "node:crypto";
import { User } from "../../db/index.js";
import { assertDevicePermission } from "../services/deviceAuthorization.service.js";
import { revokeRecoveryLocationAccess } from "../services/locationAccess.service.js";
import { evidenceStorage } from "../services/deviceEvidenceStorage.service.js";
import { AppError } from "../utils/AppError.js";
import { DeviceRecoveryProfile } from "../models/deviceRecoveryProfile.model.js";
import { withRecoveryTransaction } from "../services/recoveryNetwork/transactions.js";
import { recoveryCaseActivated, recoveryCaseClosed } from "../services/recoveryNetwork/hooks.js";

const router = Router();
router.use(authenticate, requirePersistedAccount);
type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
const route = (fn: Handler): RequestHandler => (req, res, next) => { void fn(req as AuthenticatedRequest, res, next).catch(next); };
const idOf = (req: AuthenticatedRequest) => {
  if (!req.user?.id || !Types.ObjectId.isValid(req.user.id)) throw AppError.unauthorized();
  return new Types.ObjectId(req.user.id);
};
const activeStatuses = ["ACTIVE", "UNDER_REVIEW", "RECOVERY_REPORTED", "AWAITING_OWNER_CONFIRMATION", "ESCALATED"];
const reviewerRoles = ["admin", "super_admin", "law_enforcement"];
function requireReviewer(req: AuthenticatedRequest) {
  if (!req.user || !reviewerRoles.includes(String(req.user.role).toLowerCase())) throw AppError.forbidden("An authorized recovery reviewer is required.");
}

/** Law-enforcement reviewers may access only cases explicitly assigned to them. Admin reviewers retain oversight access. */
function assertAssignedReviewer(report: any, req: AuthenticatedRequest): void {
  const role = String(req.user?.role || "").toLowerCase();
  if (!reviewerRoles.includes(role)) {
    throw AppError.forbidden("An authorized recovery reviewer is required.");
  }
  if (role === "law_enforcement" && report.assignedReviewerId?.toString() !== req.user?.id) {
    throw AppError.forbidden("This recovery case is not assigned to your reviewer account.");
  }
}
async function audit(req: AuthenticatedRequest, action: string, report: any, reason?: string) {
  await AuditLog.create({
    userId: req.user?.id, action, resource: "lost_device_report",
    resourceId: String(report._id), ipAddress: req.ip,
    deviceInfo: req.get("user-agent")?.slice(0, 300),
    metadata: { caseReference: report.caseReference, deviceId: String(report.deviceId), reason: reason?.slice(0, 500) },
  });
}
async function notify(userId: Types.ObjectId | string, title: string, message: string, priority: "low" | "medium" | "high" | "critical" = "medium") {
  const recipient = String(userId);
  const idempotencyKey = `recovery:${createHash("sha256").update(`${recipient}:${title}:${message}`).digest("hex")}`;
  await enqueueNotification({ eventType: "recovery.case_update", source: "recovery.routes", recipients: [recipient], title, message, severity: priority === "critical" ? "critical" : priority === "high" ? "error" : priority === "medium" ? "warning" : "info", notificationType: "DEVICE_ALERT", idempotencyKey });
}
async function notifyRecoveryAdmins(title: string, message: string) {
  const reviewers = await User.find({ role: { $in: ["admin", "super_admin"] } }).select("_id").limit(100);
  if (reviewers.length) await enqueueNotification({ eventType: "recovery.review_required", source: "recovery.routes", recipients: reviewers.map((reviewer) => String(reviewer._id)), title, message, severity: "error", notificationType: "CASE_ALERT", idempotencyKey: `recovery-admin:${createHash("sha256").update(`${title}:${message}`).digest("hex")}` });
}
function publicCase(doc: any, includeLocation = false) {
  const d = typeof doc.toObject === "function" ? doc.toObject() : doc;
  const allEvidenceIds = Array.from(new Set([
    ...(d.evidenceIds || []).map(String),
    ...(d.caseUpdates || []).flatMap((u: any) => (u.evidenceIds || []).map(String)),
    ...(d.recoveryUpdates || []).flatMap((u: any) => (u.evidenceIds || []).map(String)),
  ]));
  return {
    id: String(d._id), caseReference: d.caseReference, deviceId: String(d.deviceId),
    classification: d.classification, description: d.description, lastKnownAt: d.lastKnownAt,
    lastKnownLocation: includeLocation ? d.lastKnownLocation : undefined,
    contactPreference: d.contactPreference, evidenceIds: allEvidenceIds,
    status: d.status, assignedReviewerId: d.assignedReviewerId ? String(d.assignedReviewerId) : undefined,
    reviewerNotes: d.reviewerNotes, resolutionNote: d.resolutionNote,
    caseUpdates: (d.caseUpdates || []).map((u: any) => ({ submittedBy: String(u.submittedBy), submittedAt: u.submittedAt, message: u.message, evidenceIds: (u.evidenceIds || []).map(String) })),
    recoveryUpdates: (d.recoveryUpdates || []).map((u: any) => ({
      submittedBy: String(u.submittedBy), submittedAt: u.submittedAt, circumstances: u.circumstances,
      possessionStatus: u.possessionStatus, location: includeLocation ? u.location : undefined, evidenceIds: (u.evidenceIds || []).map(String),
    })),
    history: d.history, closedAt: d.closedAt, createdAt: d.createdAt, updatedAt: d.updatedAt,
  };
}
const createSchema = z.object({
  deviceId: z.string().regex(/^[a-f\d]{24}$/i),
  classification: z.enum(["lost", "suspected_theft", "confirmed_theft", "missing", "compromised"]),
  description: z.string().trim().min(10).max(3000),
  lastKnownAt: z.string().datetime().optional(),
  lastKnownLocation: z.object({
    label: z.string().trim().max(160).optional(),
  }).optional(),
  contactPreference: z.enum(["in_app", "email", "phone"]).default("in_app"),
  evidenceIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(10).default([]),
  ownerConfirmation: z.literal(true),
});
const updateSchema = z.object({ message: z.string().trim().min(5).max(2000), evidenceIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(10).default([]) });
const recoverySchema = z.object({
  circumstances: z.string().trim().min(10).max(2000),
  possessionStatus: z.enum(["owner_possession", "third_party_possession", "unknown"]),
  location: z.object({ label: z.string().trim().max(160).optional() }).optional(),
  evidenceIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(10).default([]),
});
const reasonSchema = z.object({ reason: z.string().trim().min(5).max(1500) });
const confirmSchema = z.object({ reason: z.string().trim().min(5).max(1500), password: z.string().min(1).max(200) });
const assignmentSchema = z.object({ reviewerId: z.string().regex(/^[a-f\d]{24}$/i) });
const noteSchema = z.object({ note: z.string().trim().min(5).max(3000) });

async function getOwnedCase(caseId: string, ownerId: Types.ObjectId) {
  if (!Types.ObjectId.isValid(caseId)) throw AppError.notFound("Recovery case not found");
  const report = await LostDeviceReport.findOne({ _id: caseId, verifiedOwnerId: ownerId });
  if (!report) throw AppError.notFound("Recovery case not found");
  const device = await Device.findById(report.deviceId);
  if (!device || device.owner?.toString() !== ownerId.toString() || device.ownershipVerificationStatus !== "verified") {
    throw AppError.forbidden("Current verified ownership is required to access this recovery case.");
  }
  return { report, device };
}
async function checkEvidence(ids: string[], deviceId: Types.ObjectId, actorId: Types.ObjectId) {
  if (!ids.length) return;
  const evidence = await DeviceEvidence.find({
    _id: { $in: ids.map((id) => new Types.ObjectId(id)) }, deviceId, submittedBy: actorId,
    status: "available", malwareScanStatus: "clean",
  }).select("_id");
  if (evidence.length !== ids.length) throw AppError.badRequest("Every evidence item must belong to this device, be submitted by you, and be clean and available.");
}

// Owner submits a report. A report changes SIMTRACE's internal device state only; it does not remotely lock, locate or wipe the handset.
router.post("/reports", route(async (req, res) => {
  const actor = idOf(req);
  const input = createSchema.parse(req.body);
  const device = await Device.findById(input.deviceId);
  if (!device) throw AppError.notFound("Device not found");
  await assertDevicePermission(device, actor, "view");
  if (device.owner?.toString() !== actor.toString() || device.ownershipVerificationStatus !== "verified") {
    throw AppError.forbidden("Only the current verified owner can report this device lost.");
  }
  if (await DeviceDispute.exists({ deviceId: device._id, active: true })) {
    throw new AppError("This device has an active ownership or access dispute. Submit the concern through the dispute workflow.", 423, "DEVICE_DISPUTE_ACTIVE");
  }
  if (device.securityHold) throw new AppError("This device is already under a security hold and requires review.", 423, "DEVICE_SECURITY_HOLD");
  const pendingTransfer = await DeviceTransfer.exists({ deviceId: String(device._id), status: { $in: ["pending", "accepted", "confirmed"] } });
  if (pendingTransfer) throw new AppError("A pending ownership transfer must be resolved before a lost-device report can be activated.", 409, "DEVICE_TRANSFER_PENDING");
  await checkEvidence(input.evidenceIds, device._id, actor);

  const caseReference = `STR-${new Date().getUTCFullYear()}-${new Types.ObjectId().toString().toUpperCase()}`;
  const previousStatus = device.status;
  // Crowd network search starts only when the owner has an active, consented recovery profile.
  const networkSearchEnabled = Boolean(await DeviceRecoveryProfile.exists({ deviceId: String(device._id), ownerId: String(actor), status: "protected" }));
  const now = new Date();
  // Activation is atomic: the report and the device state change commit together, or neither does.
  // Without replica-set transactions the compensating delete below restores consistency.
  const { result: report, transactional } = await withRecoveryTransaction(async (session) => {
    const options = session ? { session } : {};
    let created: any;
    try {
      [created] = await LostDeviceReport.create([{
        caseReference, deviceId: device._id, reporterId: actor, verifiedOwnerId: actor,
        classification: input.classification, description: input.description,
        lastKnownAt: input.lastKnownAt ? new Date(input.lastKnownAt) : undefined,
        lastKnownLocation: input.lastKnownLocation, contactPreference: input.contactPreference,
        evidenceIds: input.evidenceIds, status: "ACTIVE", active: true, previousDeviceStatus: device.status,
        networkSearch: networkSearchEnabled ? { enabled: true, enabledAt: now } : { enabled: false },
        history: [{ action: "REPORT_SUBMITTED_AND_ACTIVATED", actorId: actor, toStatus: "ACTIVE", occurredAt: now }],
      }], options);
    } catch (error: any) {
      if (error?.code === 11000) throw new AppError("An active lost-device report already exists for this device.", 409, "ACTIVE_LOST_REPORT_EXISTS");
      throw error;
    }
    const updated = await Device.updateOne({
      _id: device._id, owner: actor, ownershipVerificationStatus: "verified",
      status: { $in: ["active", "recovered"] },
      securityHold: { $ne: true },
    }, {
      $set: { status: "lost", locked: true },
      $push: { ownershipHistory: { action: "lost_device_reported", actorId: actor, method: "owner_authorized_recovery", note: `Case ${caseReference}; previous status ${previousStatus}`, occurredAt: now } },
    }, options);
    if (!updated.modifiedCount) {
      if (!session) await LostDeviceReport.deleteOne({ _id: created._id });
      throw new AppError("Device state changed while the report was being submitted. Refresh and try again.", 409, "DEVICE_STATE_CHANGED");
    }
    // Existing delegated grants are revoked, not silently restored after recovery.
    await Device.updateOne({ _id: device._id }, { $set: { "authorizedManagers.$[grant].revokedAt": now } }, {
      ...options, arrayFilters: [{ "grant.revokedAt": { $exists: false } }],
    });
    return created;
  });
  if (networkSearchEnabled) await recoveryCaseActivated(String(report._id));
  await audit(req, "lost_device.report_submitted", report, `Previous device state: ${previousStatus}`);
  await notify(actor, "Lost-device report activated", `Your report ${caseReference} is active. SIMTRACE has updated its internal device status and revoked active delegated access. This does not remotely lock or locate the handset.`, "high");
  await notifyRecoveryAdmins("New lost-device report", `Case ${caseReference} requires review. Open the restricted recovery queue for details.`);
  res.status(201).json({ success: true, report: publicCase(report), atomicity: transactional ? "transaction" : "compensating_writes", recoveryNetwork: { search: networkSearchEnabled ? "active" : "not_enabled", note: networkSearchEnabled ? "Participating SIMTRACE phones can now detect this device's beacon. Detection is not guaranteed." : "Enable recovery protection on the device to let participating phones detect it." }, securityResponse: { internalStatus: "lost", delegatedAccessRevoked: true, remoteLock: "unavailable_without_provider", remoteLocation: "unavailable_without_provider", remoteWipe: "unavailable_without_provider" } });
}));

router.get("/reports/mine", route(async (req, res) => {
  const actor = idOf(req);
  const reports = await LostDeviceReport.find({ verifiedOwnerId: actor }).sort({ createdAt: -1 }).limit(100);
  res.json(reports.map((r) => publicCase(r)));
}));
router.get("/reports/:id", route(async (req, res) => {
  const actor = idOf(req);
  const { report, device } = await getOwnedCase(req.params.id, actor);
  const withLocation = await LostDeviceReport.findById(report._id).select("+lastKnownLocation");
  await audit(req, "lost_device.case_viewed", report);
  res.json({ report: publicCase(withLocation, true), device: { id: String(device._id), make: device.make, model: device.get("model"), status: device.status } });
}));
router.post("/reports/:id/updates", route(async (req, res) => {
  const actor = idOf(req);
  const input = updateSchema.parse(req.body);
  const { report, device } = await getOwnedCase(req.params.id, actor);
  if (!activeStatuses.includes(report.status)) throw new AppError("This case is no longer accepting updates.", 409, "RECOVERY_CASE_CLOSED");
  await checkEvidence(input.evidenceIds, device._id, actor);
  report.caseUpdates.push({ submittedBy: actor, message: input.message, evidenceIds: input.evidenceIds, submittedAt: new Date() } as any);
  report.history.push({ action: "OWNER_CASE_UPDATE_SUBMITTED", actorId: actor, fromStatus: report.status, toStatus: report.status, reason: input.message, occurredAt: new Date() } as any);
  await report.save();
  await audit(req, "lost_device.owner_case_update", report);
  await notify(actor, "Recovery case updated", `Your update was added to case ${report.caseReference}.`);
  res.json({ success: true, report: publicCase(report) });
}));

router.post("/reports/:id/recovery", route(async (req, res) => {
  const actor = idOf(req);
  const input = recoverySchema.parse(req.body);
  const { report, device } = await getOwnedCase(req.params.id, actor);
  if (!activeStatuses.includes(report.status)) throw new AppError("This case is no longer active.", 409, "RECOVERY_CASE_CLOSED");
  await checkEvidence(input.evidenceIds, device._id, actor);
  if (input.possessionStatus === "third_party_possession") {
    const dispute = await DeviceDispute.create({
      deviceId: device._id, reporterId: actor, reason: "lost_or_stolen",
      description: `Recovery report indicates third-party possession. ${input.circumstances}`,
      evidenceIds: input.evidenceIds, active: true, status: "open", preDisputeStatus: device.status,
    });
    await Device.updateOne({ _id: device._id, owner: actor }, { $set: { securityHold: true, activeDisputeId: dispute._id, status: "suspended" } });
    const from = report.status;
    report.status = "ESCALATED";
    report.history.push({ action: "RECOVERY_ESCALATED_TO_DISPUTE", actorId: actor, fromStatus: from, toStatus: "ESCALATED", reason: input.circumstances, occurredAt: new Date() } as any);
    await report.save();
    await audit(req, "lost_device.recovery_escalated", report, input.circumstances);
    await notify(actor, "Recovery requires review", `Case ${report.caseReference} was escalated because the device is reported in third-party possession.`, "high");
    res.status(202).json({ success: true, report: publicCase(report), disputeId: String(dispute._id) });
    return;
  }
  const from = report.status;
  report.recoveryUpdates.push({ submittedBy: actor, circumstances: input.circumstances, possessionStatus: input.possessionStatus, location: input.location, evidenceIds: input.evidenceIds, submittedAt: new Date() } as any);
  report.status = input.possessionStatus === "owner_possession" ? "AWAITING_OWNER_CONFIRMATION" : "RECOVERY_REPORTED";
  report.history.push({ action: "RECOVERY_REPORTED", actorId: actor, fromStatus: from, toStatus: report.status, reason: input.circumstances, occurredAt: new Date() } as any);
  await report.save();
  await audit(req, "lost_device.recovery_reported", report);
  if (report.status === "AWAITING_OWNER_CONFIRMATION") {
    await notify(actor, "Recovery confirmation required", `Case ${report.caseReference}: reauthenticate and confirm that the device is physically back under your control.`, "high");
  } else {
    await notify(actor, "Recovery update recorded", `Your update for case ${report.caseReference} is recorded. Recovery is not confirmed yet.`, "medium");
  }
  res.json({ success: true, report: publicCase(report) });
}));
router.post("/reports/:id/confirm-recovery", route(async (req, res) => {
  const actor = idOf(req);
  const input = confirmSchema.parse(req.body);
  const { report, device } = await getOwnedCase(req.params.id, actor);
  const account = await User.findById(actor).select("+passwordHash");
  if (!account?.passwordHash || !(await bcrypt.compare(input.password, account.passwordHash))) {
    throw AppError.unauthorized("Password reauthentication failed. Recovery has not been confirmed.");
  }
  if (report.status !== "AWAITING_OWNER_CONFIRMATION" || !report.recoveryUpdates.length) throw new AppError("A recovery update must be submitted before owner confirmation.", 409, "RECOVERY_CONFIRMATION_NOT_READY");
  const latest = report.recoveryUpdates[report.recoveryUpdates.length - 1];
  if (latest.possessionStatus !== "owner_possession" || latest.submittedBy.toString() !== actor.toString()) {
    throw AppError.forbidden("Only the verified owner can confirm owner possession.");
  }
  const changed = await Device.updateOne({ _id: device._id, owner: actor, ownershipVerificationStatus: "verified", status: "lost" }, {
    $set: { status: "recovered", locked: false },
    $push: { ownershipHistory: { action: "lost_device_recovered", actorId: actor, method: "owner_reauthenticated_confirmation", note: `${report.caseReference}: ${input.reason}`, occurredAt: new Date() } },
  });
  if (!changed.modifiedCount) throw new AppError("Device state changed or is under another restriction. Reviewer intervention is required.", 409, "RECOVERY_DEVICE_STATE_CONFLICT");
  await revokeRecoveryLocationAccess(device._id, actor, "Owner confirmed device recovery; recovery tracking ended.");
  const from = report.status;
  report.status = "RECOVERED_CONFIRMED";
  report.history.push({ action: "OWNER_CONFIRMED_RECOVERY", actorId: actor, fromStatus: from, toStatus: report.status, reason: input.reason, occurredAt: new Date() } as any);
  await report.save();
  await audit(req, "lost_device.owner_confirmed_recovery", report, input.reason);
  await recoveryCaseClosed(String(report._id), new Date());
  await notify(actor, "Device recovery confirmed", `You confirmed recovery of the device in case ${report.caseReference}. The case can now be closed.`, "high");
  res.json({ success: true, report: publicCase(report), deviceStatus: "recovered" });
}));
router.post("/reports/:id/close", route(async (req, res) => {
  const actor = idOf(req);
  const input = reasonSchema.parse(req.body);
  const { report } = await getOwnedCase(req.params.id, actor);
  if (report.status !== "RECOVERED_CONFIRMED") throw new AppError("Only an owner-confirmed recovery can be closed by the owner.", 409, "RECOVERY_NOT_CONFIRMED");
  report.status = "CLOSED"; report.active = false; report.closedAt = new Date(); report.resolutionNote = input.reason;
  report.history.push({ action: "CASE_CLOSED", actorId: actor, fromStatus: "RECOVERED_CONFIRMED", toStatus: "CLOSED", reason: input.reason, occurredAt: new Date() } as any);
  await report.save();
  await audit(req, "lost_device.case_closed", report, input.reason);
  await recoveryCaseClosed(String(report._id), report.closedAt!);
  await notify(actor, "Recovery case closed", `Case ${report.caseReference} has been closed. Historical records remain available in your account.`, "medium");
  res.json({ success: true, report: publicCase(report) });
}));
router.post("/reports/:id/withdraw", route(async (req, res) => {
  const actor = idOf(req);
  const input = reasonSchema.parse(req.body);
  const { report, device } = await getOwnedCase(req.params.id, actor);
  if (!["ACTIVE", "UNDER_REVIEW", "RECOVERY_REPORTED", "ESCALATED"].includes(report.status)) throw new AppError("This case cannot be withdrawn in its current state.", 409, "RECOVERY_INVALID_TRANSITION");
  await revokeRecoveryLocationAccess(report.deviceId, actor, "Owner withdrew the lost-device recovery case.");
  report.status = "WITHDRAWN"; report.active = false; report.closedAt = new Date(); report.resolutionNote = input.reason;
  report.history.push({ action: "OWNER_WITHDREW_REPORT", actorId: actor, fromStatus: "ACTIVE", toStatus: "WITHDRAWN", reason: input.reason, occurredAt: new Date() } as any);
  await report.save();
  // Do not restore access grants. Restore device to active only if no independent hold/dispute exists.
  const dispute = await DeviceDispute.exists({ deviceId: device._id, active: true });
  if (!dispute && !device.securityHold) await Device.updateOne({ _id: device._id, owner: actor, status: "lost" }, { $set: { status: report.previousDeviceStatus, locked: false } });
  await audit(req, "lost_device.report_withdrawn", report, input.reason);
  await recoveryCaseClosed(String(report._id), report.closedAt!);
  res.json({ success: true, report: publicCase(report) });
}));

// Reviewer queue and actions. Sensitive reviewer actions require a reviewer/admin role.
router.get("/admin/reports", route(async (req, res) => {
  requireReviewer(req);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const filter: any = {};
  if (status && status !== "all") filter.status = status;
  if (String(req.user?.role).toLowerCase() === "law_enforcement") filter.assignedReviewerId = idOf(req);
  const reports = await LostDeviceReport.find(filter).sort({ createdAt: -1 }).limit(200);
  res.json(reports.map((r) => publicCase(r)));
}));
router.get("/admin/reports/:id/evidence", route(async (req, res) => {
  requireReviewer(req);
  const report = await LostDeviceReport.findById(req.params.id);
  if (!report) throw AppError.notFound("Recovery case not found");
  assertAssignedReviewer(report, req);
  const evidenceIds = publicCase(report).evidenceIds;
  const evidence = await DeviceEvidence.find({ _id: { $in: evidenceIds }, deviceId: report.deviceId })
    .select("-providerObjectKey -sha256").sort({ createdAt: 1 }).lean();
  await audit(req, "lost_device.reviewer_evidence_metadata_accessed", report);
  res.json(evidence.map((item: any) => ({
    id: String(item._id), evidenceType: item.evidenceType, originalName: item.originalName,
    mimeType: item.mimeType, sizeBytes: item.sizeBytes, status: item.status,
    malwareScanStatus: item.malwareScanStatus, createdAt: item.createdAt,
  })));
}));
router.post("/admin/reports/:id/evidence/:evidenceId/download", route(async (req, res) => {
  requireReviewer(req);
  const report = await LostDeviceReport.findById(req.params.id);
  if (!report) throw AppError.notFound("Recovery case not found");
  assertAssignedReviewer(report, req);
  if (!Types.ObjectId.isValid(req.params.evidenceId) || !publicCase(report).evidenceIds.includes(req.params.evidenceId)) {
    throw AppError.notFound("Case evidence not found");
  }
  const evidence = await DeviceEvidence.findOne({
    _id: new Types.ObjectId(req.params.evidenceId), deviceId: report.deviceId,
    status: "available", malwareScanStatus: "clean",
  }).select("+providerObjectKey");
  if (!evidence) throw AppError.notFound("Verified private evidence is unavailable");
  const signed = await evidenceStorage.createPrivateDownload({ objectKey: evidence.providerObjectKey, expiresInSeconds: 60 });
  await audit(req, "lost_device.reviewer_evidence_download_authorized", report, `Evidence ${req.params.evidenceId}; expires ${signed.expiresAt}`);
  res.json({ url: signed.downloadUrl, expiresAt: signed.expiresAt, expiresInSeconds: 60 });
}));

router.post("/admin/reports/:id/assign", route(async (req, res) => {
  requireReviewer(req);
  const actor = idOf(req); const input = assignmentSchema.parse(req.body);
  const report = await LostDeviceReport.findById(req.params.id);
  if (!report || !activeStatuses.includes(report.status)) throw AppError.notFound("Active recovery case not found");
  const actorRole = String(req.user?.role || "").toLowerCase();
  if (actorRole === "law_enforcement" && (input.reviewerId !== actor.toString() || (report.assignedReviewerId && report.assignedReviewerId.toString() !== actor.toString()))) {
    throw AppError.forbidden("Law-enforcement reviewers may only self-assign unassigned cases.");
  }
  if (actorRole === "law_enforcement" && report.assignedReviewerId?.toString() === actor.toString()) {
    // Reassignment to the same reviewer is an idempotent no-op.
  }
  const from = report.status;
  report.assignedReviewerId = new Types.ObjectId(input.reviewerId);
  report.status = "UNDER_REVIEW";
  report.history.push({ action: "REVIEWER_ASSIGNED", actorId: actor, fromStatus: from, toStatus: report.status, occurredAt: new Date() } as any);
  await report.save(); await audit(req, "lost_device.reviewer_assigned", report);
  await notify(report.verifiedOwnerId, "Recovery case assigned", `Case ${report.caseReference} has been assigned for review.`);
  await notify(report.assignedReviewerId!, "Recovery case assigned to you", `Case ${report.caseReference} is assigned to your review queue.`);
  res.json({ success: true, report: publicCase(report) });
}));
router.post("/admin/reports/:id/request-information", route(async (req, res) => {
  requireReviewer(req);
  const actor = idOf(req); const input = noteSchema.parse(req.body);
  const report = await LostDeviceReport.findById(req.params.id);
  if (!report || !activeStatuses.includes(report.status)) throw AppError.notFound("Active recovery case not found");
  assertAssignedReviewer(report, req);
  report.reviewerNotes = input.note;
  report.history.push({ action: "ADDITIONAL_INFORMATION_REQUESTED", actorId: actor, fromStatus: report.status, toStatus: report.status, reason: input.note, occurredAt: new Date() } as any);
  await report.save(); await audit(req, "lost_device.additional_information_requested", report, input.note);
  await notify(report.verifiedOwnerId, "Additional information requested", `A reviewer requested more information for case ${report.caseReference}.`);
  res.json({ success: true, report: publicCase(report) });
}));
router.post("/admin/reports/:id/escalate", route(async (req, res) => {
  requireReviewer(req);
  const actor = idOf(req); const input = reasonSchema.parse(req.body);
  const report = await LostDeviceReport.findById(req.params.id);
  if (!report || !activeStatuses.includes(report.status)) throw AppError.notFound("Active recovery case not found");
  assertAssignedReviewer(report, req);
  const from = report.status; report.status = "ESCALATED"; report.reviewerNotes = input.reason;
  report.history.push({ action: "CASE_ESCALATED", actorId: actor, fromStatus: from, toStatus: report.status, reason: input.reason, occurredAt: new Date() } as any);
  await report.save(); await audit(req, "lost_device.case_escalated", report, input.reason);
  await notify(report.verifiedOwnerId, "Recovery case escalated", `Case ${report.caseReference} requires additional review.`, "high");
  res.json({ success: true, report: publicCase(report) });
}));
router.post("/admin/reports/:id/reject", route(async (req, res) => {
  requireReviewer(req);
  const actor = idOf(req); const input = reasonSchema.parse(req.body);
  const report = await LostDeviceReport.findById(req.params.id);
  if (!report || !activeStatuses.includes(report.status)) throw AppError.notFound("Active recovery case not found");
  assertAssignedReviewer(report, req);
  await revokeRecoveryLocationAccess(report.deviceId, actor, "Recovery reviewer rejected the lost-device case.");
  report.status = "REJECTED"; report.active = false; report.closedAt = new Date(); report.resolutionNote = input.reason;
  const rejectedDevice = await Device.findById(report.deviceId);
  if (rejectedDevice && !rejectedDevice.securityHold && !(await DeviceDispute.exists({ deviceId: report.deviceId, active: true }))) {
    await Device.updateOne({ _id: report.deviceId, status: "lost" }, { $set: { status: report.previousDeviceStatus, locked: false } });
  }
  report.history.push({ action: "REPORT_REJECTED", actorId: actor, fromStatus: "ACTIVE", toStatus: "REJECTED", reason: input.reason, occurredAt: new Date() } as any);
  await report.save(); await audit(req, "lost_device.report_rejected", report, input.reason);
  await recoveryCaseClosed(String(report._id), report.closedAt!);
  await notify(report.verifiedOwnerId, "Lost-device report rejected", `Case ${report.caseReference} was rejected. Review the case for the decision reason.`, "high");
  res.json({ success: true, report: publicCase(report) });
}));
router.post("/admin/reports/:id/close", route(async (req, res) => {
  requireReviewer(req);
  const actor = idOf(req); const input = reasonSchema.parse(req.body);
  const report = await LostDeviceReport.findById(req.params.id);
  if (!report || !activeStatuses.includes(report.status)) throw AppError.notFound("Active recovery case not found");
  assertAssignedReviewer(report, req);
  await revokeRecoveryLocationAccess(report.deviceId, actor, "Recovery reviewer closed the lost-device case.");
  report.status = "CLOSED"; report.active = false; report.closedAt = new Date(); report.resolutionNote = input.reason;
  const closeDevice = await Device.findById(report.deviceId);
  if (closeDevice && !closeDevice.securityHold && !(await DeviceDispute.exists({ deviceId: report.deviceId, active: true }))) {
    await Device.updateOne({ _id: report.deviceId, status: "lost" }, { $set: { status: report.previousDeviceStatus, locked: false } });
  }
  report.history.push({ action: "REVIEWER_CLOSED_CASE", actorId: actor, fromStatus: "ACTIVE", toStatus: "CLOSED", reason: input.reason, occurredAt: new Date() } as any);
  await report.save(); await audit(req, "lost_device.admin_closed_case", report, input.reason);
  await recoveryCaseClosed(String(report._id), report.closedAt!);
  await notify(report.verifiedOwnerId, "Recovery case closed by review", `Case ${report.caseReference} has been closed following review.`, "high");
  res.json({ success: true, report: publicCase(report) });
}));

export default router;
