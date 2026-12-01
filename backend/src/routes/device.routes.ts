import { Router, Response, NextFunction, RequestHandler } from "express";
import mongoose, { Types } from "mongoose";
import { z } from "zod";
import { Device, IDevice } from "../models/device.model.js";
import { DeviceOwnershipClaim } from "../models/deviceOwnershipClaim.model.js";
import { DeviceDispute } from "../models/deviceDispute.model.js";
import { DeviceEvidence } from "../models/deviceEvidence.model.js";
import { DeviceTransfer } from "../models/deviceTransfer.model.js";
import {
  initiateDeviceTransfer,
  acceptDeviceTransfer,
  confirmDeviceTransfer,
  cancelDeviceTransfer,
} from "../services/deviceTransfer.service.js";
import { AuditLog } from "../models/auditLog.model.js";
import { enqueueNotification } from "../services/notification.service.js";
import { authenticate, AuthenticatedRequest, authorizeRoles } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { hashDeviceIdentifier, isValidDeviceIdentifier, maskDeviceIdentifier, normalizeDeviceIdentifier } from "../services/deviceIdentifier.service.js";
import { registerCanonicalDevice } from "../services/deviceRegistration.service.js";
import { evidenceStorage } from "../services/deviceEvidenceStorage.service.js";
import { malwareScanner, type MalwareScanResult } from "../services/deviceEvidenceScanning.service.js";
import { appendEvidenceCustodyEvent, getEvidenceCustodyEvents, verifyEvidenceCustody } from "../services/evidenceCustody.service.js";
import { assertEvidenceManifestSigningReady, signEvidenceManifest } from "../services/evidenceManifest.service.js";
import { assertDevicePermission, requireVerifiedOwner } from "../services/deviceAuthorization.service.js";
import { revokeDeviceLocationAccess } from "../services/locationAccess.service.js";
import { AppError } from "../utils/AppError.js";

const router = Router();
router.use(authenticate, requirePersistedAccount);

type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;

function asyncRoute(handler: Handler): RequestHandler {
  return (req, res, next) => {
    void handler(req as AuthenticatedRequest, res, next).catch(next);
  };
}

function objectId(value: string, label = "identifier"): Types.ObjectId {
  if (!Types.ObjectId.isValid(value)) throw AppError.badRequest(`Invalid ${label}`);
  return new Types.ObjectId(value);
}

function actorId(req: AuthenticatedRequest): Types.ObjectId {
  if (!req.user?.id) throw AppError.unauthorized();
  return objectId(req.user.id, "account");
}

function serializeDevice(device: IDevice | Record<string, any>, viewerId?: Types.ObjectId, transfer?: any) {
  const value: any = typeof (device as any).toObject === "function"
    ? (device as any).toObject()
    : device;
  const rawImei = String(value.imei || "");
  const rawSerial = value.serialNumber ? String(value.serialNumber) : "";
  return {
    id: String(value._id),
    _id: String(value._id),
    isOwner: Boolean(viewerId && value.owner?.toString() === viewerId.toString()),
    imei: rawImei ? maskDeviceIdentifier(rawImei) : undefined,
    imeiMasked: rawImei ? maskDeviceIdentifier(rawImei) : undefined,
    serialNumber: rawSerial ? maskDeviceIdentifier(rawSerial) : undefined,
    make: value.make,
    model: value.model,
    category: value.category || value.deviceType || "phone",
    deviceName: value.deviceName || value.nickname || [value.make, value.model].filter(Boolean).join(" "),
    nickname: value.nickname,
    deviceType: value.deviceType || value.category || "phone",
    status: value.status,
    ownershipVerificationStatus: value.ownershipVerificationStatus || "not_submitted",
    securityHold: Boolean(value.securityHold),
    ownershipVerificationMethod: value.ownershipVerificationMethod,
    ownershipVerifiedAt: value.ownershipVerifiedAt,
    verificationRequests: (value.verificationRequests || []).map((item: any) => ({
      id: String(item._id),
      method: item.method,
      status: item.status,
      submittedAt: item.submittedAt,
      reviewedAt: item.reviewedAt,
      rejectionReason: item.rejectionReason,
    })),
    ownershipHistory: (value.ownershipHistory || []).map((item: any) => ({
      action: item.action,
      method: item.method,
      occurredAt: item.occurredAt,
      note: item.note,
    })),
    pendingTransfer: transfer ? {
      transferId: transfer.transferId,
      status: transfer.status,
      initiatedAt: transfer.createdAt,
      transferType: transfer.transferType,
      recipientActionRequired: Boolean(viewerId && transfer.toUserId?.toString() === viewerId.toString() && !transfer.toUserVerified),
      ownerConfirmationRequired: Boolean(viewerId && (transfer.fromUserId || transfer.userId)?.toString() === viewerId.toString() && !transfer.fromUserVerified),
      awaitingOwnerConfirmation: Boolean(viewerId && transfer.toUserId?.toString() === viewerId.toString() && transfer.toUserVerified && !transfer.fromUserVerified),
    } : null,
    authorizedManagers: (value.authorizedManagers || [])
      .filter((item: any) => !item.revokedAt && (!item.expiresAt || new Date(item.expiresAt) > new Date()))
      .map((item: any) => ({
        id: String(item._id),
        relationship: item.relationship,
        scopes: item.scopes,
        grantedAt: item.grantedAt,
        expiresAt: item.expiresAt,
      })),
    associationStatus: value.associationStatus,
    lastSeen: value.lastSeen,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

async function writeAudit(
  req: AuthenticatedRequest,
  action: string,
  resourceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  try {
    await AuditLog.create({
      userId: req.user?.id,
      action,
      resource: "device",
      resourceId,
      ipAddress: req.ip,
      deviceInfo: req.get("user-agent")?.slice(0, 300),
      metadata,
    });
  } catch {
    // Never log identifiers or tokens. Fail the request rather than claiming an audited
    // operation when the audit record could not be persisted.
    throw new AppError("The operation could not be fully audited. Check the device state before retrying.", 503, "DEVICE_AUDIT_UNAVAILABLE");
  }
}

async function managerHas(device: IDevice, userId: Types.ObjectId, scope: "view" | "manage"): Promise<boolean> {
  const now = Date.now();
  const grant = (device.authorizedManagers || []).find((entry: any) =>
    entry.userId?.toString() === userId.toString() &&
    !entry.revokedAt &&
    (!entry.expiresAt || new Date(entry.expiresAt).getTime() > now) &&
    entry.scopes?.includes(scope),
  ) as any;
  if (!grant) return false;

  if (grant.relationship === "organization") {
    if (!grant.organizationId) return false;
    const membership = await mongoose.connection.collection("organizationmembers").findOne({
      organization: new mongoose.Types.ObjectId(String(grant.organizationId)),
      user: userId,
      status: "active",
    }, { projection: { _id: 1 } });
    return Boolean(membership);
  }
  return true;
}

async function getAccessibleDevice(
  id: string,
  userId: Types.ObjectId,
  scope: "view" | "manage" = "view",
  req?: AuthenticatedRequest,
): Promise<IDevice> {
  if (!Types.ObjectId.isValid(id)) throw AppError.notFound("Device not found");
  const device = await Device.findById(id);
  if (!device || device.status === "removed" || device.status === "revoked") {
    throw AppError.notFound("Device not found");
  }
  const isPendingRecipient = scope === "view" && Boolean(await DeviceTransfer.exists({
    deviceId: String(device._id),
    toUserId: userId.toString(),
    status: { $in: ["pending", "accepted", "confirmed"] },
  }));
  if (device.owner?.toString() !== userId.toString() && !isPendingRecipient) {
    try { await assertDevicePermission(device, userId, scope === "view" ? "view" : "manage_profile"); }
    catch {
      if (req) await writeAudit(req, "device.authorization_denied", String(device._id), { requestedScope: scope });
      throw AppError.notFound("Device not found");
    }
  }
  return device;
}

const registerSchema = z.object({
  imei: z.string().trim().regex(/^[0-9\s-]{15,22}$/, "Enter a valid 15–17 digit device identifier"),
  serialNumber: z.string().trim().max(120).optional(),
  make: z.string().trim().max(100).optional(),
  model: z.string().trim().max(120).optional(),
  category: z.enum(["phone", "tablet", "laptop", "wearable", "other"]).optional(),
  deviceName: z.string().trim().max(120).optional(),
  deviceType: z.string().trim().max(40).optional(),
  nickname: z.string().trim().max(80).optional(),
});

router.get("/transfers/pending", asyncRoute(async (req, res) => {
  const recipientId = actorId(req);
  const transfers = await DeviceTransfer.find({
    toUserId: recipientId.toString(),
    toUserVerified: { $ne: true },
    status: { $in: ["pending", "accepted", "confirmed"] },
  }).sort({ createdAt: 1 }).limit(50);
  const results = await Promise.all(transfers.map(async (transfer) => {
    const device = await Device.findById(transfer.deviceId);
    return device ? {
      transferId: transfer.transferId,
      status: transfer.status,
      initiatedAt: transfer.createdAt,
      transferType: transfer.transferType,
      device: serializeDevice(device, recipientId, transfer),
    } : null;
  }));
  res.json(results.filter(Boolean));
}));

router.get("/", asyncRoute(async (req, res) => {
  const ownerId = actorId(req);
  const devices = await Device.find({
    $or: [
      { owner: ownerId, status: { $nin: ["removed", "revoked"] } },
      {
        authorizedManagers: {
          $elemMatch: {
            userId: ownerId,
            revokedAt: { $exists: false },
            scopes: "view",
            $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }],
          },
        },
      },
    ],
  }).sort({ createdAt: -1 }).limit(100);
  const visibleDevices = await Promise.all(devices.map(async (device) => {
    if (device.owner?.toString() === ownerId.toString()) return device;
    return await managerHas(device, ownerId, "view") ? device : null;
  }));
  const filteredDevices = visibleDevices.filter((device): device is NonNullable<typeof device> => device !== null);
  const transfers = await DeviceTransfer.find({
    deviceId: { $in: filteredDevices.map((device) => String(device._id)) },
    status: { $in: ["pending", "accepted", "confirmed"] },
    $or: [{ fromUserId: ownerId.toString() }, { userId: ownerId.toString() }, { toUserId: ownerId.toString() }],
  });
  const byDevice = new Map(transfers.map((transfer) => [String(transfer.deviceId), transfer]));
  res.json(filteredDevices.map((device) => serializeDevice(device, ownerId, byDevice.get(String(device._id)))));
}));

router.post("/", asyncRoute(async (req, res) => {
  const ownerId = actorId(req);
  const input = registerSchema.parse(req.body);
  const imei = normalizeDeviceIdentifier(input.imei);
  if (!isValidDeviceIdentifier(imei)) throw AppError.badRequest("Enter a valid 15–17 digit device identifier");

  // Single canonical registration path shared with device enrollment (no parallel registry).
  const device = await registerCanonicalDevice({
    imei,
    ownerId,
    actorId: ownerId,
    serialNumber: input.serialNumber,
    make: input.make,
    model: input.model,
    category: input.category,
    deviceName: input.deviceName,
    deviceType: input.deviceType,
    nickname: input.nickname,
    source: req.get("x-client-platform")?.toLowerCase() === "mobile" ? "mobile" : "web",
    method: "account_registration_pending_verification",
  });

  await writeAudit(req, "device.registered_pending_verification", String(device._id), {
    category: input.category || (["phone", "tablet", "laptop", "wearable", "other"].includes(input.deviceType || "") ? input.deviceType as any : "phone"),
    status: "pending_verification",
  });
  res.status(201).json(serializeDevice(device, ownerId));
}));

router.post("/claims", asyncRoute(async (req, res) => {
  const claimantId = actorId(req);
  const schema = z.object({
    imei: z.string().trim().regex(/^[0-9\s-]{15,22}$/),
    method: z.enum(["purchase_receipt", "manufacturer", "carrier", "organization_assignment", "other"]),
    evidenceReference: z.string().trim().min(6).max(500).regex(/^[A-Za-z0-9:_./-]+$/, "Use an opaque evidence reference, not a public URL").refine((value) => !/^https?:\/\//i.test(value), "Public URLs are not accepted").optional(),
    evidenceIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).max(10).default([]),
  }).refine((value) => Boolean(value.evidenceReference) || value.evidenceIds.length > 0, { message: "Submit private evidence through the secure evidence workflow" });
  const input = schema.parse(req.body);
  const imei = normalizeDeviceIdentifier(input.imei);
  if (!isValidDeviceIdentifier(imei)) throw AppError.badRequest("Enter a valid 15–17 digit device identifier");
  const imeiHash = hashDeviceIdentifier(imei);
  const legacyNormalizedPattern = new RegExp(`^${imei.split("").join("[\\s-]*")}$`);
  const matched = await Device.findOne({
    $or: [{ imeiHash }, { imei }, { imei: legacyNormalizedPattern }],
  }).select("_id");
  if (input.evidenceIds.length) {
    if (!matched) throw AppError.badRequest("Register the device before attaching private evidence to an ownership claim.");
    const ids = input.evidenceIds.map((id) => objectId(id, "evidence identifier"));
    const validEvidence = await DeviceEvidence.countDocuments({ _id: { $in: ids }, deviceId: matched._id, submittedBy: claimantId, status: { $in: ["quarantined", "scan_pending", "available"] } });
    if (validEvidence !== ids.length) throw AppError.forbidden("Evidence must belong to this claimant and the matched device.");
  }
  const existingClaims = await DeviceOwnershipClaim.find({ imeiHash, activeClaim: { $ne: false }, status: { $in: ["pending_manual_review", "reviewing"] } }).select("+imeiHash");
  if (existingClaims.some((claim) => claim.claimantId.toString() === claimantId.toString())) {
    throw new AppError("A pending claim for this device is already on file.", 409, "DUPLICATE_OWNERSHIP_CLAIM");
  }
  const hasConflict = existingClaims.length > 0;
  try {
    await DeviceOwnershipClaim.create({
      claimantId,
      imeiHash,
      identifierLast4: imei.slice(-4),
      deviceId: matched?._id,
      method: input.method,
      evidenceReference: input.evidenceReference,
      evidenceIds: input.evidenceIds.map((id) => objectId(id, "evidence identifier")),
      status: "pending_manual_review",
      activeClaim: true,
      conflictFlag: hasConflict,
    });
    if (hasConflict) {
      await DeviceOwnershipClaim.updateMany({ _id: { $in: existingClaims.map((claim) => claim._id) } }, { $set: { conflictFlag: true } });
    }
  } catch (error: any) {
    if (error?.code === 11000) throw new AppError("A pending claim for this device is already on file.", 409, "DUPLICATE_OWNERSHIP_CLAIM");
    throw error;
  }
  await writeAudit(req, "device.ownership_claim_submitted", matched ? String(matched._id) : "unmatched", {
    method: input.method,
    status: "pending_manual_review",
  });
  res.status(202).json({
    status: "pending_manual_review",
    message: "Your ownership claim has been submitted for review. No ownership change has been made.",
  });
}));

router.get("/review/pending", authorizeRoles("admin", "super_admin"), asyncRoute(async (_req, res) => {
  const pending = await Device.find({ ownershipVerificationStatus: "pending_manual_review" })
    .sort({ updatedAt: 1 })
    .limit(100);
  res.json(pending.map((device) => ({
    ...serializeDevice(device),
    reviewEvidence: (device.verificationRequests || [])
      .filter((item: any) => item.status === "pending_manual_review")
      .map((item: any) => ({
        id: String(item._id),
        method: item.method,
        evidenceReference: item.evidenceReference,
        evidenceIds: (item.evidenceIds || []).map((id: any) => String(id)),
        submittedAt: item.submittedAt,
      })),
  })));
}));

router.get("/claims/pending", authorizeRoles("admin", "super_admin"), asyncRoute(async (_req, res) => {
  const claims = await DeviceOwnershipClaim.find({ status: { $in: ["pending_manual_review", "reviewing"] } })
    .select("-imeiHash")
    .sort({ createdAt: 1 })
    .limit(100)
    .lean();
  res.json(claims);
}));

router.get("/claims/mine", asyncRoute(async (req, res) => {
  const claimantId = actorId(req);
  const claims = await DeviceOwnershipClaim.find({ claimantId })
    .select("-imeiHash -evidenceReference")
    .sort({ createdAt: -1 }).limit(50).lean();
  res.json(claims);
}));

router.patch("/claims/:claimId/evidence", asyncRoute(async (req, res) => {
  const claimantId = actorId(req);
  const input = z.object({ evidenceIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).min(1).max(10) }).strict().parse(req.body);
  const ids = input.evidenceIds.map((id) => objectId(id, "evidence identifier"));
  const claim = await DeviceOwnershipClaim.findOne({ _id: objectId(req.params.claimId, "claim identifier"), claimantId, status: { $in: ["pending_manual_review", "reviewing"] } });
  if (!claim) throw AppError.notFound("Open ownership claim not found");
  if (!claim.deviceId) throw AppError.badRequest("A registered device record is required before evidence can be attached.");
  const evidence = await DeviceEvidence.find({ _id: { $in: ids }, submittedBy: claimantId, status: { $in: ["quarantined", "scan_pending", "available"] } });
  if (evidence.length !== ids.length || evidence.some((item) => claim.deviceId && !item.deviceId.equals(claim.deviceId))) {
    throw AppError.forbidden("Evidence must belong to this claimant and the device under review.");
  }
  claim.evidenceIds = Array.from(new Set([...(claim.evidenceIds || []).map(String), ...ids.map(String)])).map((id) => objectId(id, "evidence identifier"));
  await claim.save();
  await writeAudit(req, "device.ownership_claim_evidence_attached", String(claim.deviceId || claim._id), { claimId: String(claim._id), evidenceCount: ids.length });
  res.json({ id: String(claim._id), evidenceCount: claim.evidenceIds.length, status: claim.status });
}));

router.patch("/claims/:claimId/assign", authorizeRoles("admin", "super_admin"), asyncRoute(async (req, res) => {
  const reviewerId = actorId(req);
  const claim = await DeviceOwnershipClaim.findOneAndUpdate(
    { _id: objectId(req.params.claimId, "claim identifier"), status: { $in: ["pending_manual_review", "reviewing"] } },
    { $set: { assignedReviewerId: reviewerId, status: "reviewing" } },
    { new: true },
  );
  if (!claim) throw new AppError("Claim is already assigned or no longer pending.", 409, "CLAIM_ASSIGNMENT_CONFLICT");
  await writeAudit(req, "device.ownership_claim_assigned", String(claim.deviceId || claim._id), { claimId: String(claim._id) });
  res.json({ id: String(claim._id), status: claim.status, assignedReviewerId: String(reviewerId) });
}));

router.patch("/claims/:claimId/review", authorizeRoles("admin", "super_admin"), asyncRoute(async (req, res) => {
  const reviewerId = actorId(req);
  const schema = z.object({
    decision: z.enum(["approved", "rejected"]),
    evidenceReviewed: z.literal(true),
    reviewNote: z.string().trim().min(10).max(500),
  });
  const input = schema.parse(req.body);
  const claim = await DeviceOwnershipClaim.findOneAndUpdate(
    { _id: objectId(req.params.claimId, "claim identifier"), status: { $in: ["pending_manual_review", "reviewing"] }, $or: [{ assignedReviewerId: { $exists: false } }, { assignedReviewerId: null }, { assignedReviewerId: reviewerId }] },
    { $set: { status: "reviewing", assignedReviewerId: reviewerId } },
    { new: true },
  ).select("+imeiHash");
  if (!claim) throw AppError.notFound("Pending ownership claim not found");

  try {
    if (input.decision === "approved") {
      if (!claim.deviceId) throw AppError.badRequest("No matching registered device is available for adjudication; no ownership change was made.");
      const competingClaims = await DeviceOwnershipClaim.countDocuments({ _id: { $ne: claim._id }, imeiHash: claim.imeiHash, activeClaim: { $ne: false }, status: { $in: ["pending_manual_review", "reviewing"] } });
      if (competingClaims > 0) throw new AppError("Conflicting ownership claims exist. Resolve the competing claims before approval.", 409, "OWNERSHIP_CLAIM_CONFLICT");
      if (!claim.evidenceIds?.length) throw new AppError("This claim has no private evidence records. Attach evidence through the secure evidence workflow before approval.", 409, "OWNERSHIP_EVIDENCE_REQUIRED");
      const verifiedEvidence = await DeviceEvidence.countDocuments({ _id: { $in: claim.evidenceIds }, deviceId: claim.deviceId, submittedBy: claim.claimantId, status: "available", malwareScanStatus: "clean" });
      if (verifiedEvidence !== claim.evidenceIds.length) throw new AppError("Evidence must be privately stored and malware-scanned before ownership approval.", 409, "OWNERSHIP_EVIDENCE_NOT_VERIFIED");
      const device = await Device.findById(claim.deviceId);
      if (!device) throw AppError.notFound("Device record not found");
      if (device.securityHold || await DeviceDispute.exists({ deviceId: device._id, active: true })) {
        throw new AppError("Resolve the active device dispute before adjudicating an ownership claim.", 409, "DEVICE_DISPUTE_ACTIVE");
      }
      const openTransfer = await DeviceTransfer.findOne({
        deviceId: String(device._id),
        status: { $in: ["pending", "accepted", "confirmed", "disputed"] },
      });
      if (openTransfer || device.status === "ownership_transfer_pending") {
        throw new AppError("Resolve the open ownership transfer before adjudicating this claim.", 409, "TRANSFER_PENDING");
      }
      const previousOwner = device.owner;
      if (previousOwner && previousOwner.toString() !== claim.claimantId.toString()) {
        await revokeDeviceLocationAccess(device._id, reviewerId, "Ownership claim approval; previous location consents and sessions invalidated.");
      }
      const updated = await Device.findOneAndUpdate(
        { _id: device._id, owner: previousOwner },
        {
          $set: {
            owner: claim.claimantId,
            status: "active",
            ownershipVerificationStatus: "verified",
            ownershipVerificationMethod: claim.method,
            ownershipVerifiedAt: new Date(),
            associationStatus: "associated",
            authorizedManagers: [],
          },
          $push: {
            ownershipHistory: {
              action: "ownership_claim_approved",
              fromOwnerId: previousOwner,
              toOwnerId: claim.claimantId,
              actorId: reviewerId,
              method: "administrator_review",
              note: input.reviewNote,
              occurredAt: new Date(),
            },
          },
        },
        { new: true },
      );
      if (!updated) throw new AppError("Device ownership changed during review; retry after investigation.", 409, "OWNERSHIP_CHANGED_DURING_REVIEW");
    }

    claim.status = input.decision;
    claim.activeClaim = false;
    claim.reviewNote = input.reviewNote;
    claim.reviewedBy = reviewerId;
    claim.reviewedAt = new Date();
    await claim.save();
    await writeAudit(req, `device.ownership_claim_${input.decision}`, String(claim.deviceId || claim._id), {
      claimId: String(claim._id),
      decision: input.decision,
    });
    res.json({ id: String(claim._id), status: claim.status, reviewedAt: claim.reviewedAt });
  } catch (error) {
    claim.status = "pending_manual_review";
    await claim.save().catch(() => undefined);
    throw error;
  }
}));

router.get("/:id", asyncRoute(async (req, res) => {
  const userId = actorId(req);
  const device = await getAccessibleDevice(req.params.id, userId, "view", req);
  const transfer = await DeviceTransfer.findOne({
    deviceId: String(device._id),
    status: { $in: ["pending", "accepted", "confirmed"] },
    $or: [{ fromUserId: userId.toString() }, { userId: userId.toString() }, { toUserId: userId.toString() }],
  });
  res.json(serializeDevice(device, userId, transfer));
}));

router.patch("/:id", asyncRoute(async (req, res) => {
  const userId = actorId(req);
  const device = await getAccessibleDevice(req.params.id, userId, "manage", req);
  const schema = z.object({
    deviceName: z.string().trim().min(1).max(120).optional(),
    nickname: z.string().trim().max(80).optional(),
    make: z.string().trim().max(100).optional(),
    model: z.string().trim().max(120).optional(),
  }).strict();
  const changes = schema.parse(req.body);
  if (device.owner?.toString() !== userId.toString()) {
    // Delegated managers may edit labels only, never identity/manufacturer data.
    if (changes.make !== undefined || changes.model !== undefined) throw AppError.forbidden();
  }
  Object.assign(device, changes);
  await device.save();
  await writeAudit(req, "device.details_updated", String(device._id), { changedFields: Object.keys(changes) });
  res.json(serializeDevice(device, userId));
}));

router.post("/:id/verification", asyncRoute(async (req, res) => {
  const userId = actorId(req);
  const device = await getAccessibleDevice(req.params.id, userId, "manage", req);
  if (device.owner?.toString() !== userId.toString()) throw AppError.forbidden("Only the verified owner can submit ownership evidence");
  const schema = z.object({
    method: z.enum(["purchase_receipt", "manufacturer", "carrier", "organization_assignment", "other"]),
    evidenceReference: z.string().trim().min(6).max(500).regex(/^[A-Za-z0-9:_./-]+$/, "Use an opaque evidence reference, not a public URL").refine((value) => !/^https?:\/\//i.test(value), "Public URLs are not accepted").optional(),
    evidenceIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).max(10).default([]),
  }).refine((value) => Boolean(value.evidenceReference) || value.evidenceIds.length > 0, { message: "Submit an evidence reference or secure evidence record" });
  const input = schema.parse(req.body);
  if (input.evidenceIds.length) {
    const ids = input.evidenceIds.map((id) => objectId(id, "evidence identifier"));
    const evidence = await DeviceEvidence.countDocuments({ _id: { $in: ids }, deviceId: device._id, submittedBy: userId, status: { $in: ["quarantined", "scan_pending", "available"] } });
    if (evidence !== ids.length) throw AppError.forbidden("Evidence must belong to this account and device.");
  }
  device.verificationRequests.push({
    method: input.method,
    status: "pending_manual_review",
    evidenceReference: input.evidenceReference,
    evidenceIds: input.evidenceIds.map((id) => objectId(id, "evidence identifier")),
    submittedAt: new Date(),
  } as any);
  device.ownershipVerificationStatus = "pending_manual_review";
  device.status = "pending_verification";
  await device.save();
  await writeAudit(req, "device.ownership_verification_submitted", String(device._id), { method: input.method });
  res.status(202).json(serializeDevice(device, userId));
}));

router.patch("/:id/verification/assign", authorizeRoles("admin", "super_admin"), asyncRoute(async (req, res) => {
  const reviewerId = actorId(req);
  const device = await Device.findById(objectId(req.params.id, "device identifier"));
  if (!device) throw AppError.notFound("Device not found");
  const pending = [...device.verificationRequests].reverse().find((item: any) => item.status === "pending_manual_review");
  if (!pending) throw AppError.notFound("Pending verification request not found");
  (pending as any).assignedReviewerId = reviewerId;
  await device.save();
  await writeAudit(req, "device.ownership_verification_assigned", String(device._id), { verificationRequestId: String((pending as any)._id) });
  res.json({ deviceId: String(device._id), verificationRequestId: String((pending as any)._id), assignedReviewerId: String(reviewerId) });
}));

router.patch("/:id/verification/review", authorizeRoles("admin", "super_admin"), asyncRoute(async (req, res) => {
  const reviewerId = actorId(req);
  const device = await Device.findById(req.params.id);
  if (!device) throw AppError.notFound("Device not found");
  const schema = z.object({
    decision: z.enum(["verified", "rejected"]),
    evidenceReviewed: z.literal(true),
    reviewNote: z.string().trim().min(10).max(500),
  });
  const input = schema.parse(req.body);
  if (device.securityHold || await DeviceDispute.exists({ deviceId: device._id, active: true })) {
    throw new AppError("Resolve the active device dispute before reviewing ownership verification.", 409, "DEVICE_DISPUTE_ACTIVE");
  }
  const pending = [...device.verificationRequests].reverse().find((item: any) => item.status === "pending_manual_review");
  if (!pending) throw AppError.badRequest("There is no pending ownership verification request");
  if ((pending as any).assignedReviewerId && String((pending as any).assignedReviewerId) !== reviewerId.toString()) {
    throw AppError.forbidden("This verification case is assigned to another reviewer.");
  }
  if (input.decision === "verified") {
    if (!pending.evidenceIds?.length) throw new AppError("Private evidence records are required before approval.", 409, "OWNERSHIP_EVIDENCE_REQUIRED");
    const cleanEvidence = await DeviceEvidence.countDocuments({ _id: { $in: pending.evidenceIds }, deviceId: device._id, submittedBy: device.owner, status: "available", malwareScanStatus: "clean" });
    if (cleanEvidence !== pending.evidenceIds.length) throw new AppError("Evidence must be privately stored and malware-scanned before ownership approval.", 409, "OWNERSHIP_EVIDENCE_NOT_VERIFIED");
  }
  (pending as any).status = input.decision;
  (pending as any).reviewedBy = reviewerId;
  (pending as any).reviewedAt = new Date();
  (pending as any).rejectionReason = input.decision === "rejected" ? input.reviewNote : undefined;
  device.ownershipVerificationStatus = input.decision;
  device.ownershipVerificationMethod = pending.method;
  device.ownershipVerifiedAt = input.decision === "verified" ? new Date() : undefined;
  device.status = input.decision === "verified" ? "active" : "pending_verification";
  await device.save();
  await writeAudit(req, `device.ownership_verification_${input.decision}`, String(device._id), {
    reviewerId: String(reviewerId),
    method: pending.method,
  });
  res.json(serializeDevice(device));
}));

router.post("/:id/transfers", asyncRoute(async (req, res) => {
  const ownerId = actorId(req);
  const schema = z.object({
    toUserId: z.string().min(1),
    transferType: z.enum(["gift", "sale", "inheritance", "other"]),
    termsAccepted: z.literal(true),
    note: z.string().trim().max(500).optional(),
  });
  const input = schema.parse(req.body);
  await requireVerifiedOwner(req.params.id, ownerId, "transfer");
  const transfer = await initiateDeviceTransfer({
    deviceId: req.params.id,
    fromUserId: ownerId.toString(),
    toUserId: input.toUserId,
    transferType: input.transferType,
    termsAccepted: input.termsAccepted,
    createdBy: ownerId.toString(),
    note: input.note,
  });
  const device = await Device.findById(transfer.deviceId);
  if (!device) throw AppError.notFound("Device not found");
  await writeAudit(req, "device.transfer_initiated", String(device._id), { transferId: transfer.transferId, transferType: transfer.transferType });
  res.status(202).json(serializeDevice(device, ownerId, transfer));
}));

router.post("/:id/transfers/accept", asyncRoute(async (req, res) => {
  const recipientId = actorId(req);
  const transfer = await DeviceTransfer.findOne({
    deviceId: String(objectId(req.params.id, "device identifier")),
    toUserId: recipientId.toString(),
    status: { $in: ["pending", "accepted", "confirmed"] },
  });
  if (!transfer) throw AppError.notFound("Pending transfer not found");
  const completed = await acceptDeviceTransfer(transfer.transferId, recipientId.toString());
  const device = await Device.findById(completed.deviceId);
  if (!device) throw AppError.notFound("Device not found");
  await writeAudit(req, "device.transfer_accepted", String(device._id), { transferId: completed.transferId });
  res.json(serializeDevice(device, recipientId));
}));

router.post("/:id/transfers/confirm", asyncRoute(async (req, res) => {
  const ownerId = actorId(req);
  const transfer = await DeviceTransfer.findOne({
    deviceId: String(objectId(req.params.id, "device identifier")),
    $or: [{ fromUserId: ownerId.toString() }, { userId: ownerId.toString() }],
    status: { $in: ["pending", "accepted", "confirmed"] },
  });
  if (!transfer) throw AppError.notFound("Pending transfer not found");
  const confirmed = await confirmDeviceTransfer(transfer.transferId, ownerId.toString());
  await writeAudit(req, "device.transfer_owner_confirmed", String(confirmed.deviceId), { transferId: confirmed.transferId });
  const device = await Device.findById(confirmed.deviceId);
  res.json(device ? serializeDevice(device, ownerId, confirmed.status === "completed" ? undefined : confirmed) : { success: true });
}));

router.post("/:id/transfers/decline", asyncRoute(async (req, res) => {
  const recipientId = actorId(req);
  const transfer = await DeviceTransfer.findOne({
    deviceId: String(objectId(req.params.id, "device identifier")),
    toUserId: recipientId.toString(),
    status: { $in: ["pending", "accepted", "confirmed"] },
  });
  if (!transfer) throw AppError.notFound("Pending transfer not found");
  const cancelled = await cancelDeviceTransfer(transfer.transferId, recipientId.toString(), "Recipient declined transfer");
  await writeAudit(req, "device.transfer_declined", String(cancelled.deviceId), { transferId: cancelled.transferId });
  res.json({ success: true, message: "Transfer declined" });
}));

router.post("/:id/transfers/cancel", asyncRoute(async (req, res) => {
  const ownerId = actorId(req);
  const transfer = await DeviceTransfer.findOne({
    deviceId: String(objectId(req.params.id, "device identifier")),
    $or: [{ fromUserId: ownerId.toString() }, { userId: ownerId.toString() }],
    status: { $in: ["pending", "accepted", "confirmed"] },
  });
  if (!transfer) throw AppError.notFound("Pending transfer not found");
  const cancelled = await cancelDeviceTransfer(transfer.transferId, ownerId.toString(), "Owner cancelled transfer");
  await writeAudit(req, "device.transfer_cancelled", String(cancelled.deviceId), { transferId: cancelled.transferId });
  const device = await Device.findById(cancelled.deviceId);
  res.json(device ? serializeDevice(device, ownerId) : { success: true });
}));

router.post("/:id/authorizations", asyncRoute(async (req, res) => {
  const ownerId = actorId(req);
  const device = await Device.findOne({ _id: objectId(req.params.id, "device identifier"), owner: ownerId });
  if (!device || ["removed", "revoked"].includes(device.status)) throw AppError.notFound("Device not found");
  await assertDevicePermission(device, ownerId, "manage_delegation");
  const schema = z.object({
    userId: z.string().min(1),
    relationship: z.enum(["family", "organization", "caregiver", "other"]),
    organizationId: z.string().optional(),
    scopes: z.array(z.enum(["view", "manage"])).min(1).max(2),
    expiresAt: z.string().datetime().optional(),
  });
  const input = schema.parse(req.body);
  const managerId = objectId(input.userId, "authorized account");
  if (managerId.equals(ownerId)) throw AppError.badRequest("The owner does not need a separate authorization");
  const manager = await mongoose.connection.collection("users").findOne(
    { _id: managerId },
    { projection: { _id: 1, disabled: 1, isActive: 1, status: 1 } },
  );
  if (!manager || manager.disabled === true || manager.isActive === false ||
      ["disabled", "suspended", "deleted", "blocked"].includes(String(manager.status || "").toLowerCase())) {
    throw AppError.badRequest("The selected account is not eligible");
  }

  let organizationId: Types.ObjectId | undefined;
  if (input.relationship === "organization") {
    if (!input.organizationId) throw AppError.badRequest("An organization ID is required for organization access");
    organizationId = objectId(input.organizationId, "organization");
    const [ownerMembership, targetMembership] = await Promise.all([
      mongoose.connection.collection("organizationmembers").findOne({
        organization: organizationId,
        user: ownerId,
        status: "active",
        role: { $in: ["owner", "admin"] },
      }, { projection: { _id: 1 } }),
      mongoose.connection.collection("organizationmembers").findOne({
        organization: organizationId,
        user: managerId,
        status: "active",
      }, { projection: { _id: 1 } }),
    ]);
    if (!ownerMembership || !targetMembership) {
      throw AppError.forbidden("Both accounts must have the required active organization membership");
    }
  }

  const activeExisting = device.authorizedManagers.find((entry: any) =>
    entry.userId.toString() === managerId.toString() && !entry.revokedAt,
  );
  if (activeExisting) throw new AppError("An active authorization already exists for this account.", 409, "AUTHORIZATION_EXISTS");
  device.authorizedManagers.push({
    userId: managerId,
    relationship: input.relationship,
    organizationId,
    scopes: input.scopes,
    grantedBy: ownerId,
    grantedAt: new Date(),
    expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined,
  } as any);
  await device.save();
  await writeAudit(req, "device.authorization_granted", String(device._id), {
    relationship: input.relationship,
    organizationId,
    scopes: input.scopes,
  });
  res.status(201).json(serializeDevice(device, ownerId));
}));

router.delete("/:id/authorizations/:authorizationId", asyncRoute(async (req, res) => {
  const ownerId = actorId(req);
  const device = await Device.findOne({ _id: objectId(req.params.id, "device identifier"), owner: ownerId });
  if (!device) throw AppError.notFound("Device not found");
  const authorization = (device.authorizedManagers || []).find((entry: any) =>
    String((entry as any)._id) === req.params.authorizationId,
  ) as any;
  if (!authorization || authorization.revokedAt) throw AppError.notFound("Authorization not found");
  authorization.revokedAt = new Date();
  await device.save();
  await writeAudit(req, "device.authorization_revoked", String(device._id), {
    authorizationId: req.params.authorizationId,
  });
  res.json({ success: true, message: "Device authorization revoked" });
}));

router.get("/:id/history", asyncRoute(async (req, res) => {
  const ownerId = actorId(req);
  const device = await getAccessibleDevice(req.params.id, ownerId, "view", req);
  await assertDevicePermission(device, ownerId, "view_history");
  res.json({
    ownershipHistory: (device.ownershipHistory || []).map((entry: any) => ({
      action: entry.action,
      method: entry.method,
      occurredAt: entry.occurredAt,
      note: entry.note,
    })),
    verificationRequests: (device.verificationRequests || []).map((entry: any) => ({
      method: entry.method,
      status: entry.status,
      submittedAt: entry.submittedAt,
      reviewedAt: entry.reviewedAt,
      rejectionReason: entry.rejectionReason,
    })),
  });
}));

router.delete("/:id", asyncRoute(async (req, res) => {
  const ownerId = actorId(req);
  const device = await Device.findOne({ _id: objectId(req.params.id, "device identifier"), owner: ownerId });
  if (!device) throw AppError.notFound("Device not found");
  if (device.status === "ownership_transfer_pending") {
    throw new AppError("Cancel or resolve the pending transfer before removing this device.", 409, "TRANSFER_PENDING");
  }
  if (device.securityHold || await DeviceDispute.exists({ deviceId: device._id, active: true })) {
    throw new AppError("A disputed device cannot be removed while the security hold is active.", 423, "DEVICE_SECURITY_HOLD");
  }
  const now = new Date();
  device.ownershipHistory.push({
    action: "removed_from_account",
    fromOwnerId: ownerId,
    actorId: ownerId,
    method: "owner_requested_removal",
    occurredAt: now,
  } as any);
  await revokeDeviceLocationAccess(device._id, ownerId, "Device removed from the account; location consents and sessions invalidated.");
  device.owner = null;
  device.status = "removed";
  device.associationStatus = "unassigned";
  device.ownershipVerificationStatus = "not_submitted";
  device.authorizedManagers = [];
  await device.save();
  await writeAudit(req, "device.removed_from_account", String(device._id));
  res.json({ success: true, message: "Device removed from this account. The ownership record is retained for audit and conflict prevention." });
}));


// Phase 3 — secure evidence upload intents. The storage adapter is fail-closed
// until a private provider is configured; no public evidence URLs are accepted.
router.post("/:id/evidence/upload-intent", asyncRoute(async (req, res) => {
  const userId = actorId(req);
  const device = await Device.findById(objectId(req.params.id, "device identifier"));
  if (!device) throw AppError.notFound("Device not found");
  await assertDevicePermission(device, userId, "submit_evidence");
  const input = z.object({
    evidenceType: z.enum(["purchase_receipt", "manufacturer", "carrier", "organization_assignment", "identity_document", "other"]),
    originalName: z.string().trim().min(1).max(180).regex(/^[^/\\\u0000-\u001f\u007f]+$/),
    mimeType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]),
    sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024),
    sha256: z.string().regex(/^[a-f0-9]{64}$/i),
    sourceMethod: z.enum(["web_upload", "mobile_upload", "device_capture"]).optional(),
    sourceCapturedAt: z.string().datetime().optional(),
  }).strict().parse(req.body);
  const idempotencyKey = String(req.get("Idempotency-Key") || "").trim();
  if (idempotencyKey.length < 12 || idempotencyKey.length > 128) throw AppError.badRequest("A 12–128 character Idempotency-Key header is required.");
  const replay = await DeviceEvidence.findOne({ deviceId: device._id, submittedBy: userId, idempotencyKey }).select("+idempotencyKey +providerObjectKey +sha256");
  if (replay) {
    const sameRequest = replay.evidenceType === input.evidenceType && replay.originalName === input.originalName && replay.mimeType === input.mimeType && replay.sizeBytes === input.sizeBytes && replay.sha256.toLowerCase() === input.sha256.toLowerCase();
    if (!sameRequest) throw new AppError("Idempotency-Key was already used for a different evidence submission.", 409, "IDEMPOTENCY_KEY_CONFLICT");
    if (replay.status === "upload_pending") {
      const replayIntent = await evidenceStorage.createPrivateUpload({ deviceId: String(device._id), evidenceId: String(replay._id), mimeType: replay.mimeType, sizeBytes: replay.sizeBytes });
      if (replayIntent.objectKey !== replay.providerObjectKey) throw new AppError("Storage provider did not return the original evidence object for this retry.", 409, "EVIDENCE_UPLOAD_REPLAY_CONFLICT");
      res.json({ evidenceId: String(replay._id), uploadUrl: replayIntent.uploadUrl, expiresAt: replayIntent.expiresAt, requiredHeaders: replayIntent.requiredHeaders || {}, replayed: true });
      return;
    }
    res.json({ evidenceId: String(replay._id), status: replay.status, replayed: true });
    return;
  }
  const evidenceId = new Types.ObjectId();
  const intent = await evidenceStorage.createPrivateUpload({
    deviceId: String(device._id), evidenceId: String(evidenceId), mimeType: input.mimeType, sizeBytes: input.sizeBytes,
  });
  await DeviceEvidence.create({
    _id: evidenceId, deviceId: device._id, submittedBy: userId,
    evidenceType: input.evidenceType, provider: intent.provider, providerObjectKey: intent.objectKey,
    originalName: input.originalName, mimeType: input.mimeType, sizeBytes: input.sizeBytes,
    sha256: input.sha256, idempotencyKey, status: "upload_pending", malwareScanStatus: "pending",
    sourceMethod: input.sourceMethod || "web_upload", sourceCapturedAt: input.sourceCapturedAt ? new Date(input.sourceCapturedAt) : undefined, receivedAt: new Date(),
  });
  try {
    await appendEvidenceCustodyEvent({ evidenceId, deviceId: device._id, action: "UPLOAD_INTENT_CREATED", actorId: userId.toString(), actorRole: req.user?.role || "user", authorizationBasis: "device submit_evidence permission", requestId: req.get("x-request-id"), source: "web_or_mobile_upload", fileSha256: input.sha256, metadata: { evidenceType: input.evidenceType, mimeType: input.mimeType, sizeBytes: input.sizeBytes } });
  } catch (error) {
    await DeviceEvidence.deleteOne({ _id: evidenceId }).catch(() => undefined);
    await evidenceStorage.deletePrivateObject(intent.objectKey).catch(() => undefined);
    throw error;
  }
  await writeAudit(req, "device.evidence_upload_intent_created", String(device._id), { evidenceId: String(evidenceId), evidenceType: input.evidenceType });
  res.status(201).json({ evidenceId: String(evidenceId), uploadUrl: intent.uploadUrl, expiresAt: intent.expiresAt, requiredHeaders: intent.requiredHeaders || {} });
}));

router.post("/:id/evidence/:evidenceId/complete", asyncRoute(async (req, res) => {
  const userId = actorId(req);
  const device = await Device.findById(objectId(req.params.id, "device identifier"));
  if (!device) throw AppError.notFound("Device not found");
  await assertDevicePermission(device, userId, "submit_evidence");
  const evidence = await DeviceEvidence.findOne({ _id: objectId(req.params.evidenceId, "evidence identifier"), deviceId: device._id, submittedBy: userId, status: "upload_pending" }).select("+providerObjectKey +sha256");
  if (!evidence) throw AppError.notFound("Pending evidence upload not found");
  const stored = await evidenceStorage.verifyPrivateObject({ objectKey: evidence.providerObjectKey, expectedSha256: evidence.sha256, expectedSizeBytes: evidence.sizeBytes, expectedMimeType: evidence.mimeType });
  if (stored.sha256.toLowerCase() !== evidence.sha256.toLowerCase() || stored.sizeBytes !== evidence.sizeBytes) {
    await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "INTEGRITY_FAILED", actorId: userId.toString(), actorRole: req.user?.role || "user", authorizationBasis: "device submit_evidence permission", requestId: req.get("x-request-id"), fileSha256: evidence.sha256, reason: "Stored object did not match submitted digest or size.", status: "integrity_failed", malwareScanStatus: "not_configured" });
    await writeAudit(req, "device.evidence_integrity_failed", String(device._id), { evidenceId: String(evidence._id) });
    throw new AppError("Uploaded evidence failed its integrity check.", 422, "EVIDENCE_INTEGRITY_FAILED");
  }
  evidence.status = "scan_pending";
  evidence.malwareScanStatus = "pending";
  await evidence.save();
  await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "INTEGRITY_VERIFIED", actorId: userId.toString(), actorRole: req.user?.role || "user", authorizationBasis: "device submit_evidence permission", requestId: req.get("x-request-id"), fileSha256: stored.sha256, metadata: { sizeBytes: stored.sizeBytes } });
  await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "SCAN_STARTED", actorId: "system", actorRole: "system", authorizationBasis: "server-side evidence quarantine workflow", fileSha256: stored.sha256, status: "scan_pending", malwareScanStatus: "pending" });
  let scan: MalwareScanResult;
  try {
    scan = await malwareScanner.scanPrivateObject({ provider: evidence.provider, objectKey: evidence.providerObjectKey, sha256: evidence.sha256 });
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 300) : "Scanner failure";
    evidence.malwareScan = { ...(evidence.malwareScan || {}), provider: malwareScanner.name, status: "unavailable", failureReason: reason, retryCount: (evidence.malwareScan?.retryCount || 0) + 1 };
    await evidence.save();
    await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "SCAN_UNAVAILABLE", actorId: "system", actorRole: "system", authorizationBasis: "server-side quarantine workflow", fileSha256: evidence.sha256, reason: "Configured malware scanner did not complete; evidence remains quarantined.", metadata: { provider: malwareScanner.name, failureReason: reason, retryCount: evidence.malwareScan.retryCount } });
    throw error;
  }
  const resultingStatus = scan.status === "clean" ? "available" : "rejected";
  await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: scan.status === "clean" ? "SCAN_CLEAN" : "SCAN_INFECTED", actorId: "system", actorRole: "system", authorizationBasis: "authenticated malware scanner result", fileSha256: evidence.sha256, metadata: { engine: scan.engine, version: scan.version, scannedAt: scan.scannedAt.toISOString(), signature: scan.signature, correlationId: scan.correlationId }, status: resultingStatus, malwareScanStatus: scan.status });
  evidence.malwareScanStatus = scan.status;
  evidence.status = resultingStatus;
  evidence.malwareScan = { provider: malwareScanner.name, version: scan.version, scannedAt: scan.scannedAt, status: scan.status, detection: scan.signature, retryCount: evidence.malwareScan?.retryCount || 0, correlationId: scan.correlationId };
  await evidence.save();
  await writeAudit(req, "device.evidence_scan_completed", String(device._id), { evidenceId: String(evidence._id), scanEngine: scan.engine, scanStatus: scan.status });
  res.json({ id: String(evidence._id), status: evidence.status, malwareScanStatus: evidence.malwareScanStatus, scannedAt: scan.scannedAt });
}));

router.post("/:id/evidence/:evidenceId/rescan", asyncRoute(async (req, res) => {
  if (!["admin", "super_admin"].includes(req.user?.role || "")) throw AppError.forbidden("Only authorized evidence reviewers may request a rescan.");
  const device = await Device.findById(objectId(req.params.id, "device identifier"));
  if (!device) throw AppError.notFound("Device not found");
  const evidence = await DeviceEvidence.findOne({ _id: objectId(req.params.evidenceId, "evidence identifier"), deviceId: device._id }).select("+providerObjectKey +sha256");
  if (!evidence || ["deleted", "retention_pending", "integrity_failed"].includes(evidence.status)) throw AppError.notFound("Evidence is not eligible for malware rescan.");
  const stored = await evidenceStorage.verifyPrivateObject({ objectKey: evidence.providerObjectKey, expectedSha256: evidence.sha256, expectedSizeBytes: evidence.sizeBytes, expectedMimeType: evidence.mimeType });
  evidence.status = "scan_pending"; evidence.malwareScanStatus = "pending"; await evidence.save();
  await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "SCAN_STARTED", actorId: actorId(req).toString(), actorRole: req.user?.role || "admin", authorizationBasis: "authorized administrator requested malware rescan", fileSha256: stored.sha256, status: "scan_pending", malwareScanStatus: "pending" });
  try {
    const scan = await malwareScanner.scanPrivateObject({ provider: evidence.provider, objectKey: evidence.providerObjectKey, sha256: evidence.sha256 });
    const status = scan.status === "clean" ? "available" : "rejected";
    evidence.status = status; evidence.malwareScanStatus = scan.status;
    evidence.malwareScan = { provider: malwareScanner.name, version: scan.version, scannedAt: scan.scannedAt, status: scan.status, detection: scan.signature, retryCount: evidence.malwareScan?.retryCount || 0, correlationId: scan.correlationId };
    await evidence.save();
    await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: scan.status === "clean" ? "SCAN_CLEAN" : "SCAN_INFECTED", actorId: "system", actorRole: "system", authorizationBasis: "authenticated malware scanner result", fileSha256: evidence.sha256, metadata: { engine: scan.engine, version: scan.version, scannedAt: scan.scannedAt.toISOString(), signature: scan.signature, correlationId: scan.correlationId }, status, malwareScanStatus: scan.status });
    res.json({ evidenceId: String(evidence._id), status, malwareScanStatus: scan.status, scannedAt: scan.scannedAt });
  } catch (error) {
    evidence.malwareScan = { ...(evidence.malwareScan || {}), provider: malwareScanner.name, status: "unavailable", failureReason: error instanceof Error ? error.message.slice(0, 300) : "Scanner failure", retryCount: (evidence.malwareScan?.retryCount || 0) + 1 };
    await evidence.save();
    await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "SCAN_UNAVAILABLE", actorId: "system", actorRole: "system", authorizationBasis: "server-side quarantine workflow", fileSha256: evidence.sha256, reason: "Administrative rescan did not complete; evidence remains unavailable." });
    throw error;
  }
}));

router.get("/:id/evidence", asyncRoute(async (req, res) => {
  const userId = actorId(req);
  const isReviewer = ["admin", "super_admin"].includes(req.user?.role || "");
  const device = isReviewer
    ? await Device.findById(objectId(req.params.id, "device identifier"))
    : await getAccessibleDevice(req.params.id, userId, "view", req);
  if (!device) throw AppError.notFound("Device not found");
  const filter: Record<string, unknown> = { deviceId: device._id, status: { $ne: "deleted" } };
  if (!isReviewer && device.owner?.toString() !== userId.toString()) filter.submittedBy = userId;
  const evidence = await DeviceEvidence.find(filter).select("-providerObjectKey").sort({ createdAt: -1 }).limit(100).lean();
  await writeAudit(req, "device.evidence_metadata_accessed", String(device._id), { count: evidence.length });
  res.json(evidence.map((item: any) => ({ id: String(item._id), evidenceType: item.evidenceType, originalName: item.originalName, mimeType: item.mimeType, sizeBytes: item.sizeBytes, sha256: item.sha256, sourceMethod: item.sourceMethod, sourceCapturedAt: item.sourceCapturedAt, receivedAt: item.receivedAt, legalHold: item.legalHold, retentionUntil: item.retentionUntil, status: item.status, malwareScanStatus: item.malwareScanStatus, malwareScan: item.malwareScan, createdAt: item.createdAt })));
}));

router.get("/:id/evidence/:evidenceId/custody", asyncRoute(async (req, res) => {
  const userId = actorId(req);
  const isReviewer = ["admin", "super_admin"].includes(req.user?.role || "");
  const device = isReviewer
    ? await Device.findById(objectId(req.params.id, "device identifier"))
    : await getAccessibleDevice(req.params.id, userId, "view", req);
  if (!device) throw AppError.notFound("Device not found");
  const evidence = await DeviceEvidence.findOne({ _id: objectId(req.params.evidenceId, "evidence identifier"), deviceId: device._id, ...(isReviewer ? {} : { submittedBy: userId }) });
  if (!evidence) throw AppError.notFound("Evidence not found");
  const events = await getEvidenceCustodyEvents(evidence._id, 500);
  await writeAudit(req, "device.evidence_custody_accessed", String(device._id), { evidenceId: String(evidence._id), eventCount: events.length });
  res.json({ evidenceId: String(evidence._id), custodySequence: (evidence as any).custodySequence || 0, custodyHeadHash: (evidence as any).custodyHeadHash, events });
}));

router.post("/:id/evidence/:evidenceId/verify-custody", asyncRoute(async (req, res) => {
  const userId = actorId(req);
  const isReviewer = ["admin", "super_admin"].includes(req.user?.role || "");
  const device = isReviewer
    ? await Device.findById(objectId(req.params.id, "device identifier"))
    : await getAccessibleDevice(req.params.id, userId, "view", req);
  if (!device) throw AppError.notFound("Device not found");
  const evidence = await DeviceEvidence.findOne({ _id: objectId(req.params.evidenceId, "evidence identifier"), deviceId: device._id, ...(isReviewer ? {} : { submittedBy: userId }) });
  if (!evidence) throw AppError.notFound("Evidence not found");
  const result = await verifyEvidenceCustody(evidence._id);
  await writeAudit(req, "device.evidence_custody_verification", String(device._id), { evidenceId: String(evidence._id), valid: result.valid, eventCount: result.eventCount });
  res.json(result);
}));

router.post("/:id/evidence/:evidenceId/export-manifest", asyncRoute(async (req, res) => {
  const userId = actorId(req);
  const isReviewer = ["admin", "super_admin"].includes(req.user?.role || "");
  const device = isReviewer ? await Device.findById(objectId(req.params.id, "device identifier")) : await getAccessibleDevice(req.params.id, userId, "view", req);
  if (!device) throw AppError.notFound("Device not found");
  const evidence = await DeviceEvidence.findOne({ _id: objectId(req.params.evidenceId, "evidence identifier"), deviceId: device._id, ...(isReviewer ? {} : { submittedBy: userId }), status: "available", malwareScanStatus: "clean" }).select("+sha256 +providerObjectKey");
  if (!evidence) throw AppError.notFound("Verified evidence record not found");
  assertEvidenceManifestSigningReady();
  const stored = await evidenceStorage.verifyPrivateObject({ objectKey: evidence.providerObjectKey, expectedSha256: evidence.sha256, expectedSizeBytes: evidence.sizeBytes, expectedMimeType: evidence.mimeType });
  if (stored.sha256.toLowerCase() !== evidence.sha256.toLowerCase() || stored.sizeBytes !== evidence.sizeBytes) {
    await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "INTEGRITY_FAILED", actorId: "system", actorRole: "system", authorizationBasis: "server-side export integrity recheck", fileSha256: evidence.sha256, reason: "Stored object failed integrity recheck before manifest export.", status: "integrity_failed" });
    throw new AppError("Evidence integrity verification failed; export is blocked.", 422, "EVIDENCE_INTEGRITY_FAILED");
  }
  const chainCheck = await verifyEvidenceCustody(evidence._id);
  if (!chainCheck.valid) throw new AppError("Evidence custody history failed verification; export is blocked.", 409, "EVIDENCE_CUSTODY_INVALID", chainCheck.failures);
  await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "INTEGRITY_VERIFIED", actorId: "system", actorRole: "system", authorizationBasis: "server-side export integrity recheck", fileSha256: stored.sha256, metadata: { sizeBytes: stored.sizeBytes } });
  await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "EXPORTED", actorId: userId.toString(), actorRole: req.user?.role || "user", authorizationBasis: isReviewer ? "reviewer role and device scope" : "device view permission", requestId: req.get("x-request-id"), fileSha256: evidence.sha256, metadata: { format: "SIMTRACE_EVIDENCE_MANIFEST_V1" } });
  const finalChainCheck = await verifyEvidenceCustody(evidence._id);
  if (!finalChainCheck.valid) throw new AppError("Evidence custody history failed verification after export event.", 409, "EVIDENCE_CUSTODY_INVALID", finalChainCheck.failures);
  const custody = await getEvidenceCustodyEvents(evidence._id);
  const manifest = {
    schema: "SIMTRACE_EVIDENCE_MANIFEST_V1", generatedAt: new Date().toISOString(),
    evidence: { id: String(evidence._id), deviceId: String(device._id), submittedBy: String(evidence.submittedBy), evidenceType: evidence.evidenceType, originalName: evidence.originalName, mimeType: evidence.mimeType, sizeBytes: evidence.sizeBytes, sha256: evidence.sha256, receivedAt: evidence.receivedAt, sourceMethod: evidence.sourceMethod, sourceCapturedAt: evidence.sourceCapturedAt || null, malwareScanStatus: evidence.malwareScanStatus, integrityStatus: evidence.status },
    custody: custody.map((event: any) => ({ sequence: event.sequence, action: event.action, actorId: event.actorId, actorRole: event.actorRole, occurredAt: event.occurredAt, serverReceivedAt: event.serverReceivedAt, authorizationBasis: event.authorizationBasis, fileSha256: event.fileSha256, previousEventHash: event.previousEventHash, eventHash: event.eventHash })),
    custodyVerification: finalChainCheck,
    limitations: ["This manifest does not itself establish authorship, truthfulness, legal admissibility or source-device clock accuracy.", "Ed25519 signature verification requires trusting the separately distributed public key.", "This is a metadata and custody manifest; it does not contain the original evidence bytes."],
  };
  const signature = signEvidenceManifest(manifest);
  await writeAudit(req, "device.evidence_manifest_exported", String(device._id), { evidenceId: String(evidence._id), manifestDigest: signature.digest });
  res.json({ manifest, signature });
}));

router.patch("/:id/evidence/:evidenceId/legal-hold", asyncRoute(async (req, res) => {
  if (!["admin", "super_admin"].includes(req.user?.role || "")) throw AppError.forbidden("Reviewer authorization is required.");
  const userId = actorId(req);
  const device = await Device.findById(objectId(req.params.id, "device identifier"));
  if (!device) throw AppError.notFound("Device not found");
  const input = z.object({ active: z.boolean(), reason: z.string().trim().min(10).max(1000) }).strict().parse(req.body);
  const evidence = await DeviceEvidence.findOne({ _id: objectId(req.params.evidenceId, "evidence identifier"), deviceId: device._id }).select("+providerObjectKey +sha256");
  if (!evidence) throw AppError.notFound("Evidence not found");
  if (input.active && evidence.status === "retention_pending") throw new AppError("Evidence disposal is already in progress; legal hold cannot be applied after the atomic retention claim.", 409, "EVIDENCE_RETENTION_CLAIMED");
  if (Boolean(evidence.legalHold) !== input.active) {
    await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: input.active ? "LEGAL_HOLD_APPLIED" : "LEGAL_HOLD_RELEASED", actorId: userId.toString(), actorRole: req.user?.role || "admin", authorizationBasis: "admin or super_admin reviewer role", reason: input.reason, fileSha256: evidence.sha256, legalHold: input.active });
    evidence.legalHold = input.active;
  }
  await writeAudit(req, input.active ? "device.evidence_legal_hold_applied" : "device.evidence_legal_hold_released", String(device._id), { evidenceId: String(evidence._id) });
  res.json({ evidenceId: String(evidence._id), legalHold: evidence.legalHold });
}));

router.post("/:id/evidence/:evidenceId/download", asyncRoute(async (req, res) => {
  const userId = actorId(req);
  const device = await Device.findById(objectId(req.params.id, "device identifier"));
  if (!device) throw AppError.notFound("Device not found");
  const isReviewer = ["admin", "super_admin"].includes(req.user?.role || "");
  if (!isReviewer) await assertDevicePermission(device, userId, "view");
  const evidence = await DeviceEvidence.findOne({
    _id: objectId(req.params.evidenceId, "evidence identifier"), deviceId: device._id,
    status: "available", malwareScanStatus: "clean",
    ...(isReviewer ? {} : { submittedBy: userId }),
  }).select("+providerObjectKey");
  if (!evidence) throw AppError.notFound("Verified evidence record not found");
  const stored = await evidenceStorage.verifyPrivateObject({ objectKey: evidence.providerObjectKey, expectedSha256: evidence.sha256, expectedSizeBytes: evidence.sizeBytes, expectedMimeType: evidence.mimeType });
  if (stored.sha256.toLowerCase() !== evidence.sha256.toLowerCase() || stored.sizeBytes !== evidence.sizeBytes) {
    await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "INTEGRITY_FAILED", actorId: "system", actorRole: "system", authorizationBasis: "server-side download integrity recheck", fileSha256: evidence.sha256, reason: "Stored object failed integrity recheck before download authorization.", status: "integrity_failed" });
    throw new AppError("Evidence integrity verification failed; download is blocked.", 422, "EVIDENCE_INTEGRITY_FAILED");
  }
  await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "INTEGRITY_VERIFIED", actorId: "system", actorRole: "system", authorizationBasis: "server-side download integrity recheck", fileSha256: stored.sha256, metadata: { sizeBytes: stored.sizeBytes } });
  const signed = await evidenceStorage.createPrivateDownload({ objectKey: evidence.providerObjectKey, expiresInSeconds: 60 });
  await appendEvidenceCustodyEvent({ evidenceId: evidence._id, deviceId: device._id, action: "DOWNLOAD_AUTHORIZED", actorId: userId.toString(), actorRole: req.user?.role || "user", authorizationBasis: isReviewer ? "reviewer role and case/device scope" : "device view permission", requestId: req.get("x-request-id"), fileSha256: evidence.sha256, metadata: { expiresAt: signed.expiresAt.toISOString() } });
  await writeAudit(req, "device.evidence_download_authorized", String(device._id), { evidenceId: String(evidence._id), expiresAt: signed.expiresAt });
  res.json({ downloadUrl: signed.downloadUrl, expiresAt: signed.expiresAt });
}));

// A dispute immediately places a server-enforced hold. Only a reviewer can resolve it.
router.post("/:id/disputes", asyncRoute(async (req, res) => {
  const reporterId = actorId(req);
  const device = await Device.findById(objectId(req.params.id, "device identifier"));
  if (!device || ["removed", "revoked"].includes(device.status)) throw AppError.notFound("Device not found");
  const input = z.object({
    reason: z.enum(["ownership_conflict", "unauthorized_access", "lost_or_stolen", "incorrect_transfer", "other"]),
    description: z.string().trim().min(20).max(2000),
    evidenceIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).max(10).default([]),
  }).strict().parse(req.body);
  const evidenceIds = input.evidenceIds.map((id) => objectId(id, "evidence identifier"));
  if (evidenceIds.length) {
    const ownedEvidence = await DeviceEvidence.countDocuments({ _id: { $in: evidenceIds }, deviceId: device._id, submittedBy: reporterId, status: { $in: ["quarantined", "scan_pending", "available"] } });
    if (ownedEvidence !== evidenceIds.length) throw AppError.forbidden("Dispute evidence must be submitted through an authorized private evidence workflow.");
  }
  if (await DeviceEvidence.exists({ deviceId: device._id, status: "retention_pending" })) throw new AppError("Evidence retention is in progress for this device. Retry after the retention operation completes.", 409, "EVIDENCE_RETENTION_IN_PROGRESS");
  let dispute;
  try {
    dispute = await DeviceDispute.create({
      deviceId: device._id, reporterId, againstUserId: device.owner || undefined,
      reason: input.reason, description: input.description, evidenceIds,
      status: "open", active: true, preDisputeStatus: device.status,
    });
  } catch (error: any) {
    if (error?.code === 11000) throw new AppError("An active dispute already exists for this device.", 409, "DEVICE_DISPUTE_EXISTS");
    throw error;
  }
  const held = await Device.findOneAndUpdate(
    { _id: device._id, securityHold: { $ne: true }, evidenceRetentionClaimId: { $exists: false } },
    { $set: { securityHold: true, activeDisputeId: dispute._id } },
    { new: true },
  );
  if (!held) {
    await DeviceDispute.deleteOne({ _id: dispute._id });
    throw new AppError("The device already has an active security hold. Refresh and contact support.", 409, "DEVICE_SECURITY_HOLD");
  }
  await DeviceTransfer.updateMany(
    { deviceId: String(device._id), status: { $in: ["pending", "accepted", "confirmed"] } },
    { $set: { status: "disputed", disputeRaised: true, disputeRaisedBy: reporterId.toString(), disputeReason: input.description.slice(0, 500) } },
  );
  const notificationRecipients = Array.from(new Set([String(device.owner || ""), reporterId.toString()].filter(Boolean)));
  let notificationsPersisted = true;
  try {
    await enqueueNotification({ eventType: "device.dispute_opened", source: "device.routes", recipients: notificationRecipients, title: "SIMTRACE device dispute opened", message: "A device ownership or access dispute has been recorded. Sensitive operations are restricted pending review.", severity: "critical", notificationType: "SECURITY_ALERT", requiresAcknowledgement: true, escalationAfterSeconds: 900, escalationRole: "admin", idempotencyKey: `device-dispute-opened:${String(dispute._id)}` });
  } catch { notificationsPersisted = false; }
  await writeAudit(req, "device.dispute_opened", String(device._id), { disputeId: String(dispute._id), reason: input.reason, notificationsPersisted });
  res.status(202).json({ id: String(dispute._id), status: dispute.status, securityHold: true, notificationsPersisted, message: "Dispute recorded. Sensitive device operations are restricted pending review." });
}));

router.patch("/disputes/:disputeId/evidence", asyncRoute(async (req, res) => {
  const reporterId = actorId(req);
  const input = z.object({ evidenceIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).min(1).max(10) }).strict().parse(req.body);
  const ids = input.evidenceIds.map((id) => objectId(id, "evidence identifier"));
  const dispute = await DeviceDispute.findOne({ _id: objectId(req.params.disputeId, "dispute identifier"), reporterId, active: true });
  if (!dispute) throw AppError.notFound("Active dispute not found");
  const evidence = await DeviceEvidence.find({ _id: { $in: ids }, deviceId: dispute.deviceId, submittedBy: reporterId, status: { $in: ["quarantined", "scan_pending", "available"] } });
  if (evidence.length !== ids.length) throw AppError.forbidden("Dispute evidence must belong to the reporting account and disputed device.");
  dispute.evidenceIds = Array.from(new Set([...(dispute.evidenceIds || []).map(String), ...ids.map(String)])).map((id) => objectId(id, "evidence identifier"));
  await dispute.save();
  await writeAudit(req, "device.dispute_evidence_attached", String(dispute.deviceId), { disputeId: String(dispute._id), evidenceCount: ids.length });
  res.json({ id: String(dispute._id), evidenceCount: dispute.evidenceIds.length, status: dispute.status });
}));

router.get("/disputes/mine", asyncRoute(async (req, res) => {
  const reporterId = actorId(req);
  const disputes = await DeviceDispute.find({ $or: [{ reporterId }, { againstUserId: reporterId }] }).select("-reviewerNotes").sort({ createdAt: -1 }).limit(100).lean();
  res.json(disputes);
}));

router.get("/disputes/pending", authorizeRoles("admin", "super_admin"), asyncRoute(async (_req, res) => {
  const disputes = await DeviceDispute.find({ active: true, status: { $in: ["open", "reviewing"] } }).sort({ createdAt: 1 }).limit(100).lean();
  res.json(disputes.map((item: any) => ({ id: String(item._id), deviceId: String(item.deviceId), reporterId: String(item.reporterId), againstUserId: item.againstUserId ? String(item.againstUserId) : undefined, reason: item.reason, description: item.description, evidenceIds: (item.evidenceIds || []).map(String), status: item.status, createdAt: item.createdAt })));
}));

router.patch("/disputes/:disputeId/review", authorizeRoles("admin", "super_admin"), asyncRoute(async (req, res) => {
  const reviewerId = actorId(req);
  const input = z.object({ reviewerNotes: z.string().trim().min(10).max(3000) }).strict().parse(req.body);
  const dispute = await DeviceDispute.findOneAndUpdate(
    { _id: objectId(req.params.disputeId, "dispute identifier"), active: true, status: { $in: ["open", "reviewing"] }, $or: [{ assignedReviewerId: { $exists: false } }, { assignedReviewerId: null }, { assignedReviewerId: reviewerId }] },
    { $set: { status: "reviewing", assignedReviewerId: reviewerId, reviewerNotes: input.reviewerNotes } },
    { new: true },
  );
  if (!dispute) throw AppError.notFound("Active dispute not found");
  await writeAudit(req, "device.dispute_assigned_for_review", String(dispute.deviceId), { disputeId: String(dispute._id) });
  res.json({ id: String(dispute._id), status: dispute.status, assignedReviewerId: String(reviewerId) });
}));

router.patch("/disputes/:disputeId/resolve", authorizeRoles("admin", "super_admin"), asyncRoute(async (req, res) => {
  const reviewerId = actorId(req);
  const input = z.object({
    outcome: z.enum(["owner_confirmed", "reporter_confirmed", "rejected"]),
    evidenceReviewed: z.literal(true),
    resolutionNote: z.string().trim().min(20).max(1000),
  }).strict().parse(req.body);
  const dispute = await DeviceDispute.findOneAndUpdate(
    { _id: objectId(req.params.disputeId, "dispute identifier"), active: true, status: { $in: ["open", "reviewing"] }, $or: [{ assignedReviewerId: { $exists: false } }, { assignedReviewerId: null }, { assignedReviewerId: reviewerId }] },
    { $set: { status: "resolving", assignedReviewerId: reviewerId } },
    { new: true },
  );
  if (!dispute) throw new AppError("Dispute is already being resolved or is no longer active.", 409, "DISPUTE_RESOLUTION_CONFLICT");
  const device = await Device.findOne({ _id: dispute.deviceId, securityHold: true, activeDisputeId: dispute._id });
  if (!device) {
    dispute.status = "reviewing";
    await dispute.save();
    throw new AppError("Device/dispute state changed. No resolution was applied.", 409, "DISPUTE_STATE_CONFLICT");
  }
  const now = new Date();
  const previousOwnerForDispute = device.owner || undefined;
  if (input.outcome === "reporter_confirmed" && previousOwnerForDispute && !previousOwnerForDispute.equals(dispute.reporterId)) {
    await revokeDeviceLocationAccess(device._id, reviewerId, "Dispute adjudication is changing device ownership; previous location consents and sessions invalidated.");
  }
  if (input.outcome === "reporter_confirmed") {
    if (!dispute.evidenceIds?.length) {
      dispute.status = "reviewing";
      await dispute.save();
      throw new AppError("The reporting claimant must attach private evidence before ownership can be reassigned.", 409, "DISPUTE_EVIDENCE_REQUIRED");
    }
    const cleanEvidence = await DeviceEvidence.countDocuments({ _id: { $in: dispute.evidenceIds }, deviceId: device._id, submittedBy: dispute.reporterId, status: "available", malwareScanStatus: "clean" });
    if (cleanEvidence !== dispute.evidenceIds.length) {
      dispute.status = "reviewing";
      await dispute.save();
      throw new AppError("Dispute evidence must be privately stored and malware-scanned before ownership reassignment.", 409, "DISPUTE_EVIDENCE_NOT_VERIFIED");
    }
    const previousOwner = device.owner || undefined;
    device.owner = dispute.reporterId;
    device.ownershipVerificationStatus = "verified";
    device.ownershipVerificationMethod = "administrator_dispute_adjudication";
    device.ownershipVerifiedAt = now;
    device.status = "active";
    device.associationStatus = "associated";
    device.authorizedManagers = [];
    device.ownershipHistory.push({ action: "dispute_resolved_reporter_confirmed", fromOwnerId: previousOwner, toOwnerId: dispute.reporterId, actorId: reviewerId, method: "administrator_dispute_adjudication", note: input.resolutionNote, occurredAt: now } as any);
  } else if (input.outcome === "owner_confirmed") {
    device.status = dispute.preDisputeStatus === "ownership_transfer_pending" ? "active" : (dispute.preDisputeStatus as any) || "active";
    device.ownershipHistory.push({ action: "dispute_resolved_owner_confirmed", fromOwnerId: device.owner || undefined, toOwnerId: device.owner || undefined, actorId: reviewerId, method: "administrator_dispute_adjudication", note: input.resolutionNote, occurredAt: now } as any);
  } else {
    device.status = dispute.preDisputeStatus === "ownership_transfer_pending" ? "active" : (dispute.preDisputeStatus as any) || "active";
    device.ownershipHistory.push({ action: "dispute_rejected", fromOwnerId: device.owner || undefined, toOwnerId: device.owner || undefined, actorId: reviewerId, method: "administrator_dispute_adjudication", note: input.resolutionNote, occurredAt: now } as any);
  }
  device.securityHold = false;
  device.activeDisputeId = undefined;
  const updateSet: Record<string, unknown> = {
    owner: device.owner, status: device.status, ownershipVerificationStatus: device.ownershipVerificationStatus,
    ownershipVerificationMethod: device.ownershipVerificationMethod, ownershipVerifiedAt: device.ownershipVerifiedAt,
    associationStatus: device.associationStatus, authorizedManagers: device.authorizedManagers,
    securityHold: false, ownershipHistory: device.ownershipHistory,
  };
  const updatedDevice = await Device.findOneAndUpdate(
    { _id: device._id, securityHold: true, activeDisputeId: dispute._id },
    { $set: updateSet, $unset: { activeDisputeId: 1 } },
    { new: true },
  );
  if (!updatedDevice) {
    dispute.status = "reviewing";
    await dispute.save();
    throw new AppError("Device state changed during dispute resolution. Retry after review.", 409, "DISPUTE_STATE_CONFLICT");
  }
  await DeviceTransfer.updateMany(
    { deviceId: String(device._id), status: "disputed" },
    { $set: { status: "resolved", disputeResolved: true, disputeResolution: input.resolutionNote, updatedBy: reviewerId.toString() } },
  );
  dispute.status = input.outcome === "owner_confirmed" ? "resolved_owner_confirmed" : input.outcome === "reporter_confirmed" ? "resolved_claimant_confirmed" : "rejected";
  dispute.active = false;
  dispute.resolutionNote = input.resolutionNote;
  dispute.resolvedBy = reviewerId;
  dispute.resolvedAt = now;
  await dispute.save();
  const resolutionRecipients = Array.from(new Set([String(updatedDevice.owner || ""), String(dispute.reporterId)].filter(Boolean)));
  let notificationsPersisted = true;
  try {
    await enqueueNotification({ eventType: "device.dispute_resolved", source: "device.routes", recipients: resolutionRecipients, title: "SIMTRACE device dispute resolved", message: "The device dispute has been reviewed. Sign in to view the updated device authorization status.", severity: "error", notificationType: "SECURITY_ALERT", idempotencyKey: `device-dispute-resolved:${String(dispute._id)}` });
  } catch { notificationsPersisted = false; }
  await writeAudit(req, "device.dispute_resolved", String(device._id), { disputeId: String(dispute._id), outcome: input.outcome, notificationsPersisted });
  res.json({ id: String(dispute._id), status: dispute.status, securityHold: false, notificationsPersisted, ownershipVerificationStatus: updatedDevice.ownershipVerificationStatus });
}));

export default router;
