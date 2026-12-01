import { Router, RequestHandler, Response, NextFunction } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { authenticate, AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { Family, FamilyMembership, FamilyInvitation, FamilyConsent, FamilyCheckIn, SafeguardingReport, FamilyAccessAudit, FamilyRelationshipSlot, SafeguardingReviewerGrant } from "../models/familySafety.model.js";
import { User } from "../../db/index.js";
import { enqueueNotification } from "../services/notification.service.js";
import { AppError } from "../utils/AppError.js";
import { LocationConsent, TrackingSession } from "../models/location.model.js";

const router = Router();
router.use(authenticate, requirePersistedAccount);
type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
const route = (fn: Handler): RequestHandler => (req, res, next) => { void fn(req as AuthenticatedRequest, res, next).catch(next); };
const actor = (req: AuthenticatedRequest) => { if (!req.user?.id || !Types.ObjectId.isValid(req.user.id)) throw AppError.unauthorized(); return req.user.id; };
const idParam = (value: string) => { if (!Types.ObjectId.isValid(value)) throw AppError.notFound("Resource not found"); return value; };
const allowedPermissions = ["receive_safety_alerts", "receive_checkin_alerts", "request_checkin", "view_location", "manage_dependent_safety", "emergency_assistance"] as const;
const permissionSchema = z.array(z.enum(allowedPermissions)).max(6).default([]);
async function audit(actorUserId: string, action: string, familyId?: string, subjectUserId?: string, resourceId?: string, metadata: Record<string, unknown> = {}) {
  await FamilyAccessAudit.create({ actorUserId, action, familyId, subjectUserId, resourceId, metadata });
}
async function revokeLocationSharesForConsent(consent: any, revokedBy: string) {
  if (!Types.ObjectId.isValid(String(consent.userId)) || !Types.ObjectId.isValid(String(consent.grantedToUserId))) return;
  const rows = await LocationConsent.find({
    ownerId: new Types.ObjectId(String(consent.userId)),
    recipientId: new Types.ObjectId(String(consent.grantedToUserId)),
    purpose: "family_safety",
    status: "GRANTED",
  }).select("_id");
  if (!rows.length) return;
  const ids = rows.map((row: any) => row._id);
  await LocationConsent.updateMany({ _id: { $in: ids }, status: "GRANTED" }, {
    $set: { status: "REVOKED", revokedAt: new Date(), revokedBy: new Types.ObjectId(revokedBy) },
    $push: { history: { state: "REVOKED", actorId: new Types.ObjectId(revokedBy), at: new Date(), reason: "Family consent revoked" } },
  });
  await TrackingSession.updateMany({ consentId: { $in: ids }, status: { $in: ["ACTIVE", "PAUSED"] } }, {
    $set: { status: "REVOKED", stoppedAt: new Date(), stopReason: "Family consent revoked" },
  });
}
async function activeMember(familyId: string, userId: string) {
  const membership: any = await FamilyMembership.findOne({ familyId, userId, status: "active" });
  if (!membership) throw AppError.forbidden("An active family relationship is required");
  if (membership.role !== "owner" && membership.consentId) {
    const consent: any = await FamilyConsent.findOne({
      _id: membership.consentId, status: "active", expiresAt: { $gt: new Date() },
    }).lean();
    if (!consent) {
      membership.permissions = [];
    } else if (consent.grantedToUserId === userId) {
      membership.permissions = membership.permissions.filter((permission: string) => consent.permissions.includes(permission));
    }
  }
  return membership;
}
async function assertFamilyManager(familyId: string, userId: string) {
  const membership = await activeMember(familyId, userId);
  if (membership.role !== "owner" && !membership.permissions.includes("manage_dependent_safety")) throw AppError.forbidden("Family management permission required");
  return membership;
}

const MAX_ACTIVE_GUARDIANS_PER_PERSON = 2;
const MAX_ACTIVE_DEPENDANTS_PER_GUARDIAN = 2;

async function activeGuardianCountForPerson(personUserId: string): Promise<number> {
  const now = new Date();
  const activeConsents: any[] = await FamilyConsent.find({ userId: personUserId, status: "active", $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: now } }] }).select("_id").lean();
  const consentIds = activeConsents.map((item) => item._id);
  const [reserved, legacy] = await Promise.all([
    FamilyRelationshipSlot.countDocuments({ kind: "guardian_for_person", userId: personUserId }),
    consentIds.length ? FamilyMembership.countDocuments({ role: "guardian", status: "active", consentId: { $in: consentIds } }) : Promise.resolve(0),
  ]);
  return Math.max(reserved, legacy);
}

async function activeDependantCountForGuardian(guardianUserId: string): Promise<number> {
  const now = new Date();
  const activeConsents: any[] = await FamilyConsent.find({ grantedToUserId: guardianUserId, status: "active", $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: now } }] }).select("_id").lean();
  const consentIds = activeConsents.map((item) => item._id);
  const [reserved, legacy] = await Promise.all([
    FamilyRelationshipSlot.countDocuments({ kind: "dependant_for_guardian", userId: guardianUserId }),
    consentIds.length ? FamilyMembership.countDocuments({ role: "dependent", status: "active", consentId: { $in: consentIds } }) : Promise.resolve(0),
  ]);
  return Math.max(reserved, legacy);
}

async function createRelationshipSlot(kind: "guardian_for_person" | "dependant_for_guardian", userId: string, membership: any, consent: any) {
  const existing = await FamilyRelationshipSlot.findOne({ membershipId: membership._id });
  if (existing) return existing;
  for (const slot of [0, 1]) {
    try {
      return await FamilyRelationshipSlot.create({ kind, userId, slot, membershipId: membership._id, consentId: consent._id });
    } catch (error: any) {
      if (error?.code !== 11000) throw error;
      const alreadyReserved = await FamilyRelationshipSlot.findOne({ membershipId: membership._id });
      if (alreadyReserved) return alreadyReserved;
    }
  }
  return null;
}

async function ensureLegacyCapacityReservations(role: "guardian" | "dependent", capacityOwner: string, kind: "guardian_for_person" | "dependant_for_guardian") {
  // Backfill active relationships on demand as a safety net; run the dedicated
  // migration before deployment as well. Unique slot indexes make concurrent
  // backfills deterministic and prevent duplicate reservations.
  const rows: any[] = await FamilyMembership.find({ role, status: "active", consentId: { $exists: true } }).lean();
  for (const row of rows) {
    const consent: any = await FamilyConsent.findById(row.consentId).lean();
    if (!consent || consent.status !== "active" || (consent.expiresAt && consent.expiresAt <= new Date())) continue;
    const owner = role === "guardian" ? String(consent.userId) : String(consent.grantedToUserId);
    if (owner !== capacityOwner) continue;
    const reserved = await createRelationshipSlot(kind, capacityOwner, row, consent);
    if (!reserved) throw AppError.badRequest("Existing family relationships exceed the supported capacity. Contact SIMTRACE support to reconcile the records.");
  }
}

async function reserveRelationshipCapacity(role: "guardian" | "dependent", membership: any, consent: any) {
  const kind = role === "guardian" ? "guardian_for_person" : "dependant_for_guardian";
  const capacityOwner = role === "guardian" ? String(consent.userId) : String(consent.grantedToUserId);
  await ensureLegacyCapacityReservations(role, capacityOwner, kind);
  const reserved = await createRelationshipSlot(kind, capacityOwner, membership, consent);
  if (reserved) return reserved;
  throw AppError.badRequest(role === "guardian"
    ? "This person already has the maximum of 2 active guardians"
    : "This guardian already has the maximum of 2 active dependants");
}

/**
 * Early, non-reserving capacity check used before an invitation is created or accepted, so
 * users get a clear error instead of a dangling invitation. The authoritative enforcement
 * remains reserveRelationshipCapacity() (unique slot indexes) at acceptance time.
 * (Restored: the routes called this helper but its definition had been removed, which made
 * these endpoints throw ReferenceError at runtime.)
 */
async function assertRelationshipCapacity(role: "guardian" | "dependent", capacityOwner: string) {
  const kind = role === "guardian" ? "guardian_for_person" : "dependant_for_guardian";
  const used = await FamilyRelationshipSlot.countDocuments({ kind, userId: capacityOwner });
  if (used >= 2) {
    throw AppError.badRequest(role === "guardian"
      ? "This person already has the maximum of 2 active guardians"
      : "This guardian already has the maximum of 2 active dependants");
  }
}

async function releaseRelationshipCapacity(membershipId: string) {
  await FamilyRelationshipSlot.deleteOne({ membershipId });
}

async function enqueueFamilyEvent(input: { familyId: string; eventType: string; subjectUserId: string; recipients: string[]; permission: string; title: string; message: string; severity?: "info" | "warning" | "error" | "critical"; resourceId?: string; requiresAcknowledgement?: boolean; escalationAfterSeconds?: number }) {
  const recipients = [...new Set(input.recipients)].filter((id) => id !== input.subjectUserId);
  return enqueueNotification({
    eventType: input.eventType, source: "family-safety", recipients, title: input.title, message: input.message,
    severity: input.severity || "info", notificationType: "SECURITY_ALERT", resourceId: input.resourceId,
    requiresAcknowledgement: input.requiresAcknowledgement, escalationAfterSeconds: input.escalationAfterSeconds,
    idempotencyKey: `${input.eventType}:${input.resourceId || input.familyId}:${Date.now()}`,
    payload: { familyAuthorization: { familyId: input.familyId, subjectUserId: input.subjectUserId, requiredPermission: input.permission } },
  });
}

router.post("/families", route(async (req, res) => {
  const userId = actor(req);
  const input = z.object({ name: z.string().trim().min(2).max(100) }).parse(req.body);
  const family = await Family.create({ name: input.name, createdBy: userId });
  await FamilyMembership.create({ familyId: family._id, userId, role: "owner", status: "active", permissions: ["receive_safety_alerts", "receive_checkin_alerts", "request_checkin", "view_location", "manage_dependent_safety"] });
  await audit(userId, "family.created", String(family._id));
  res.status(201).json({ family });
}));

router.get("/relationships/capacity", route(async (req, res) => {
  const userId = actor(req);
  const [guardians, dependants] = await Promise.all([
    activeGuardianCountForPerson(userId),
    activeDependantCountForGuardian(userId),
  ]);
  res.json({
    guardians: { active: guardians, maximum: MAX_ACTIVE_GUARDIANS_PER_PERSON, remaining: Math.max(0, MAX_ACTIVE_GUARDIANS_PER_PERSON - guardians) },
    dependants: { active: dependants, maximum: MAX_ACTIVE_DEPENDANTS_PER_GUARDIAN, remaining: Math.max(0, MAX_ACTIVE_DEPENDANTS_PER_GUARDIAN - dependants) },
  });
}));

router.get("/families", route(async (req, res) => {
  const userId = actor(req);
  const memberships = await FamilyMembership.find({ userId, status: { $in: ["active", "pending_review", "pending"] } }).lean();
  const ids = memberships.map((m: any) => m.familyId);
  const families = await Family.find({ _id: { $in: ids }, status: "active" }).lean();
  res.json({ families, memberships });
}));

router.get("/families/:familyId/members", route(async (req, res) => {
  const userId = actor(req); const familyId = idParam(req.params.familyId);
  await activeMember(familyId, userId);
  const memberships: any[] = await FamilyMembership.find({ familyId, status: { $in: ["active", "pending_review", "pending"] } }).lean();
  const [users, consents]: any[] = await Promise.all([
    User.find({ _id: { $in: memberships.map((item) => item.userId) } }).select("name").lean(),
    FamilyConsent.find({ _id: { $in: memberships.map((item) => item.consentId).filter(Boolean) } }).select("status permissions grantedAt expiresAt").lean(),
  ]);
  const names = new Map(users.map((item: any) => [String(item._id), item.name]));
  const consentById = new Map(consents.map((item: any) => [String(item._id), item]));
  res.json({ members: memberships.map((item) => {
    const consent: any = consentById.get(String(item.consentId));
    return {
      id: String(item._id), userId: item.userId, name: names.get(item.userId) || "Family member",
      role: item.role, status: item.status,
      permissions: consent
        ? (consent.status === "active" && (!consent.expiresAt || consent.expiresAt > new Date()) ? item.permissions.filter((permission: string) => consent.permissions.includes(permission)) : [])
        : item.permissions,
      consentId: consent ? String(consent._id) : null,
      consentSubjectUserId: consent?.userId || null,
      consentRecipientUserId: consent?.grantedToUserId || null,
      consentStatus: consent ? (consent.expiresAt && consent.expiresAt <= new Date() ? "expired" : consent.status) : "not_recorded", consentExpiresAt: consent?.expiresAt || null,
    };
  }) });
}));

router.get("/families/:familyId/invitations", route(async (req, res) => {
  const userId = actor(req); const familyId = idParam(req.params.familyId);
  await assertFamilyManager(familyId, userId);
  const invitations = await FamilyInvitation.find({ familyId }).sort({ createdAt: -1 }).limit(100)
    .select("inviteeUserId role relationship purpose requestedPermissions status expiresAt createdAt").lean();
  res.json({ invitations });
}));

router.post("/families/:familyId/invitations", route(async (req, res) => {
  const userId = actor(req); const familyId = idParam(req.params.familyId);
  await assertFamilyManager(familyId, userId);
  const input = z.object({
    inviteeUserId: z.string().refine(Types.ObjectId.isValid).optional(),
    inviteeEmail: z.string().trim().email().max(254).optional(),
    role: z.enum(["guardian", "dependent", "adult_member", "trusted_contact"]),
    relationship: z.string().trim().max(60).optional(),
    purpose: z.string().trim().min(10).max(300),
    permissions: permissionSchema,
  }).refine((value) => Boolean(value.inviteeUserId || value.inviteeEmail), "A registered account email is required").parse(req.body);
  const invitee: any = input.inviteeUserId
    ? await User.findById(input.inviteeUserId).select("_id name email").lean()
    : await User.findOne({ email: input.inviteeEmail!.toLowerCase() }).select("_id name email").lean();
  // Email invitations deliberately return the same HTTP status and response
  // whether or not an account exists, preventing account enumeration.
  if (!invitee) {
    if (input.inviteeEmail) { res.status(202).json({ accepted: true, message: "If this address belongs to a SIMTRACE account, an invitation has been sent." }); return; }
    throw AppError.notFound("Registered account not found");
  }
  const inviteeUserId = String(invitee._id);
  if (inviteeUserId === userId) throw AppError.badRequest("You cannot invite yourself");
  if (input.role === "guardian" || input.role === "dependent") await assertRelationshipCapacity(input.role, userId);
  const existing = await FamilyMembership.findOne({ familyId, userId: inviteeUserId, status: { $in: ["active", "pending", "pending_review"] } });
  if (existing) throw AppError.badRequest("This account already has an active or pending family relationship");
  await FamilyInvitation.updateMany({ familyId, inviteeUserId, status: "pending", expiresAt: { $lte: new Date() } }, { $set: { status: "expired" } });
  const pendingInvitation = await FamilyInvitation.findOne({ familyId, inviteeUserId, status: "pending", expiresAt: { $gt: new Date() } });
  if (pendingInvitation) throw AppError.badRequest("An unexpired invitation already exists for this account");
  let invitation: any;
  try {
    invitation = await FamilyInvitation.create({
      familyId, invitedBy: userId, inviteeUserId, role: input.role, relationship: input.relationship,
      purpose: input.purpose, requestedPermissions: input.permissions,
      expiresAt: new Date(Date.now() + 7 * 86400000),
    });
  } catch (error: any) {
    if (error?.code === 11000) throw AppError.badRequest("An unexpired invitation already exists for this account");
    throw error;
  }
  await enqueueNotification({ eventType: "family.invitation", source: "family-safety", recipients: [inviteeUserId], title: "Family safety invitation",
    message: "You have a family safety invitation. Sign in to review its purpose and requested permissions.", severity: "info", notificationType: "SECURITY_ALERT",
    resourceUrl: "/guardian", idempotencyKey: `family-invitation:${String(invitation._id)}` });
  await audit(userId, "family.invitation_created", familyId, inviteeUserId, String(invitation._id), { role: input.role, permissionCount: input.permissions.length });
  if (input.inviteeEmail) {
    res.status(202).json({ accepted: true, message: "If this address belongs to a SIMTRACE account, an invitation has been sent." });
  } else {
    res.status(201).json({ invitation: { id: invitation._id, status: invitation.status, expiresAt: invitation.expiresAt } });
  }
}));

router.get("/invitations/pending", route(async (req, res) => {
  const userId = actor(req);
  const invitations = await FamilyInvitation.find({ inviteeUserId: userId, status: "pending", expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).lean();
  res.json({ invitations });
}));

router.post("/invitations/:invitationId/respond", route(async (req, res) => {
  const userId = actor(req); const invitationId = idParam(req.params.invitationId);
  const input = z.object({ decision: z.enum(["accept", "reject"]), consentVersion: z.string().min(1).max(20).default("1.0") }).parse(req.body);
  const invitation = await FamilyInvitation.findOne({ _id: invitationId, inviteeUserId: userId, status: "pending", expiresAt: { $gt: new Date() } });
  if (!invitation) throw AppError.notFound("Valid invitation not found");
  if (input.decision === "reject") {
    invitation.status = "rejected"; invitation.respondedAt = new Date(); await invitation.save();
    await audit(userId, "family.invitation_rejected", String(invitation.familyId), userId, String(invitation._id));
    await enqueueNotification({ eventType: "family.invitation_rejected", source: "family-safety", recipients: [invitation.invitedBy], title: "Family invitation declined", message: "A family safety invitation was declined. No relationship or permissions were activated.", severity: "info", notificationType: "SECURITY_ALERT", idempotencyKey: `family-rejected:${String(invitation._id)}` });
    res.json({ status: "rejected" });
    return;
  }
  const guardianReviewRequired = invitation.role === "dependent" || invitation.role === "guardian";
  if (invitation.role === "guardian" || invitation.role === "dependent") {
    await assertRelationshipCapacity(invitation.role, String(invitation.invitedBy));
  }
  const consent = await FamilyConsent.create({
    familyId: invitation.familyId,
    userId: invitation.role === "guardian" || invitation.role === "trusted_contact" ? invitation.invitedBy : userId,
    grantedToUserId: invitation.role === "guardian" || invitation.role === "trusted_contact" ? userId : invitation.invitedBy,
    relationship: invitation.relationship || invitation.role,
    relationshipRole: invitation.role,
    purpose: invitation.purpose, permissions: invitation.requestedPermissions, consentVersion: input.consentVersion, expiresAt: new Date(Date.now() + 90 * 86400000),
    authorizationMethod: "authenticated_explicit_acceptance", status: guardianReviewRequired ? "pending_review" : "active",
  });
  const membership = await FamilyMembership.create({
    familyId: invitation.familyId, userId, role: invitation.role, relationship: invitation.relationship,
    status: guardianReviewRequired ? "pending_review" : "active",
    permissions: invitation.role === "guardian" || invitation.role === "trusted_contact"
      ? (guardianReviewRequired ? [] : invitation.requestedPermissions)
      : [],
    consentId: consent._id,
  });
  invitation.status = guardianReviewRequired ? "pending_review" : "accepted"; invitation.respondedAt = new Date(); await invitation.save();
  await audit(userId, "family.consent_granted", String(invitation.familyId), userId, String(consent._id), { status: consent.status, permissionCount: consent.permissions.length });
  await enqueueNotification({ eventType: "family.invitation_accepted", source: "family-safety", recipients: [invitation.invitedBy], title: "Family invitation response",
    message: guardianReviewRequired ? "The invitation was accepted and is awaiting safeguarding review. No guardian permissions are active." : "The family invitation was accepted and the relationship is active.",
    severity: "info", notificationType: "SECURITY_ALERT", idempotencyKey: `family-response:${String(invitation._id)}` });
  res.json({ status: membership.status, membershipId: membership._id, consentId: consent._id });
}));

router.get("/admin/safeguarding-reviewers", route(async (req, res) => {
  actor(req); // asserts an authenticated account
  if (String(req.user?.role).toLowerCase() !== "super_admin") throw AppError.forbidden("Only Super Admin can view safeguarding reviewer grants");
  const grants = await SafeguardingReviewerGrant.find({}).sort({ grantedAt: -1 }).limit(200).lean();
  res.json({ grants });
}));

router.post("/admin/safeguarding-reviewers", route(async (req, res) => {
  const userId = actor(req);
  if (String(req.user?.role).toLowerCase() !== "super_admin") throw AppError.forbidden("Only Super Admin can grant safeguarding-review authority");
  const input = z.object({ reviewerUserId: z.string().refine(Types.ObjectId.isValid), reason: z.string().trim().min(20).max(500), expiresAt: z.string().datetime() }).parse(req.body);
  if (input.reviewerUserId === userId) throw AppError.badRequest("Super Admin cannot use this route to delegate review authority to themselves");
  const reviewer: any = await User.findById(input.reviewerUserId).select("role").lean();
  if (!reviewer || String(reviewer.role).toLowerCase() !== "admin") throw AppError.badRequest("Safeguarding review authority can only be granted to an existing admin account");
  const expiresAt = new Date(input.expiresAt);
  if (expiresAt <= new Date() || expiresAt.getTime() > Date.now() + 90 * 86400000) throw AppError.badRequest("Reviewer grants must expire within 90 days");
  const grant = await SafeguardingReviewerGrant.findOneAndUpdate({ reviewerUserId: input.reviewerUserId }, { $set: { reviewerUserId: input.reviewerUserId, grantedByUserId: userId, reason: input.reason, active: true, grantedAt: new Date(), expiresAt, revokedAt: null, revokedByUserId: null } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  await audit(userId, "family.safeguarding_reviewer_granted", undefined, input.reviewerUserId, String(grant._id), { expiresAt: expiresAt.toISOString() });
  res.status(201).json({ grant: { reviewerUserId: grant.reviewerUserId, active: grant.active, expiresAt: grant.expiresAt } });
}));

router.delete("/admin/safeguarding-reviewers/:reviewerUserId", route(async (req, res) => {
  const userId = actor(req);
  if (String(req.user?.role).toLowerCase() !== "super_admin") throw AppError.forbidden("Only Super Admin can revoke safeguarding-review authority");
  const reviewerUserId = idParam(req.params.reviewerUserId);
  const grant: any = await SafeguardingReviewerGrant.findOneAndUpdate({ reviewerUserId, active: true }, { $set: { active: false, revokedAt: new Date(), revokedByUserId: userId } }, { new: true });
  if (!grant) throw AppError.notFound("Active safeguarding reviewer grant not found");
  await audit(userId, "family.safeguarding_reviewer_revoked", undefined, reviewerUserId, String(grant._id));
  res.json({ revoked: true });
}));

router.post("/admin/memberships/:membershipId/review", route(async (req, res) => {
  const userId = actor(req);
  const role = String(req.user?.role || "").toLowerCase();
  const reviewerGrant = role === "admin" ? await SafeguardingReviewerGrant.findOne({ reviewerUserId: userId, active: true, expiresAt: { $gt: new Date() } }).lean() : null;
  if (role !== "super_admin" && !reviewerGrant) throw AppError.forbidden("An active Super Admin-issued safeguarding reviewer grant is required");
  const membershipId = idParam(req.params.membershipId);
  const input = z.object({ decision: z.enum(["approve", "reject"]), evidenceReference: z.string().trim().min(8).max(300), reviewNotes: z.string().trim().min(10).max(1000) }).parse(req.body);
  const membership: any = await FamilyMembership.findById(membershipId);
  if (!membership || membership.status !== "pending_review") throw AppError.notFound("Pending safeguarding review not found");
  const consent: any = membership.consentId ? await FamilyConsent.findById(membership.consentId) : null;
  if (!consent || consent.status !== "pending_review") throw AppError.badRequest("A pending explicit consent record is required");
  if (input.decision === "approve") {
    if (membership.role === "guardian" || membership.role === "dependent") {
      const relationshipConsent: any = await FamilyConsent.findById(membership.consentId).lean();
      if (!relationshipConsent) throw AppError.badRequest("Relationship consent record is missing");
      await reserveRelationshipCapacity(membership.role, membership, relationshipConsent);
    }
    membership.status = "active";
    membership.permissions = membership.role === "guardian" || membership.role === "trusted_contact" ? consent.permissions : [];
    membership.verifiedBy = userId;
    membership.verifiedAt = new Date();
    membership.updatedAt = new Date();
    consent.status = "active";
    consent.authorizationMethod = "verified_guardian_review";
  } else {
    membership.status = "revoked";
    membership.permissions = [];
    consent.status = "revoked";
    consent.revokedAt = new Date();
    consent.revokedBy = userId;
  }
  await Promise.all([membership.save(), consent.save()]);
  await audit(userId, `family.guardian_review_${input.decision}`, String(membership.familyId), String(membership.userId), membershipId, {
    evidenceReference: input.evidenceReference, reviewNotes: input.reviewNotes,
  });
  const family = await Family.findById(membership.familyId).select("createdBy").lean() as any;
  await enqueueNotification({ eventType: `family.guardian_review_${input.decision}`, source: "family-safety", recipients: [...new Set([String(membership.userId), String(family?.createdBy || "")])].filter(Boolean), title: "Family safeguarding review updated", message: input.decision === "approve" ? "The requested family relationship passed the platform's administrative review. Review records are available in SIMTRACE." : "The requested family relationship was not approved. No family permissions were activated.", severity: "info", notificationType: "SECURITY_ALERT", idempotencyKey: `family-review:${membershipId}:${input.decision}` });
  res.json({ status: membership.status, permissionsActivated: input.decision === "approve" });
}));

router.patch("/memberships/:membershipId/permissions", route(async (req, res) => {
  const userId = actor(req);
  const membershipId = idParam(req.params.membershipId);
  const input = z.object({ permissions: permissionSchema }).parse(req.body);
  const membership: any = await FamilyMembership.findOne({ _id: membershipId, userId, status: "active" });
  if (!membership) throw AppError.notFound("Active family membership not found");
  let consent: any = null;
  if (membership.consentId) {
    consent = await FamilyConsent.findOne({ _id: membership.consentId, status: "active", expiresAt: { $gt: new Date() } });
    if (!consent) throw AppError.forbidden("This relationship no longer has active consent");
    if (consent.grantedToUserId !== userId) throw AppError.forbidden("The subject manages consent through the consent controls, not recipient membership settings");
    if (input.permissions.some((permission) => !membership.permissions.includes(permission) || !consent.permissions.includes(permission))) {
      throw AppError.forbidden("A recipient may only reduce permissions already granted and accepted");
    }
  } else if (input.permissions.some((permission) => !membership.permissions.includes(permission))) {
    throw AppError.forbidden("Membership permissions can only be reduced. Additional privileges require a new authorized role assignment.");
  }
  membership.permissions = input.permissions;
  membership.updatedAt = new Date();
  await membership.save();
  if (consent) {
    if (!input.permissions.includes("view_location")) await revokeLocationSharesForConsent(consent, userId);
    if (!input.permissions.includes("receive_checkin_alerts")) {
      await FamilyCheckIn.updateMany({ familyId: consent.familyId, subjectUserId: consent.userId, status: { $in: ["scheduled", "missed"] } }, {
        $pull: { recipientUserIds: consent.grantedToUserId },
      });
    }
  }
  await audit(userId, "family.permissions_updated", String(membership.familyId), userId, membershipId, { permissions: input.permissions });
  if (consent) {
    await enqueueNotification({ eventType: "family.permissions_changed", source: "family-safety", recipients: [consent.userId], title: "Family safety permissions changed", message: "A family recipient reduced the permissions they use for your relationship. Review the current sharing status in SIMTRACE.", severity: "info", notificationType: "SECURITY_ALERT", idempotencyKey: `family-recipient-permissions:${membershipId}:${new Date(membership.updatedAt).getTime()}` });
  }
  res.json({ permissions: membership.permissions });
}));

router.patch("/consents/:consentId/permissions", route(async (req, res) => {
  const userId = actor(req);
  const consentId = idParam(req.params.consentId);
  const input = z.object({ permissions: permissionSchema }).parse(req.body);
  const consent: any = await FamilyConsent.findOne({ _id: consentId, userId, status: "active", expiresAt: { $gt: new Date() } });
  if (!consent) throw AppError.notFound("Active consent owned by this account was not found");
  if (input.permissions.some((permission) => !consent.permissions.includes(permission))) throw AppError.forbidden("Consent permissions can only be reduced. Expanding access requires a new invitation and acceptance.");
  consent.permissions = input.permissions;
  consent.version = (consent.version || 1) + 1;
  await consent.save();
  if (!input.permissions.includes("view_location")) await revokeLocationSharesForConsent(consent, userId);
  if (!input.permissions.includes("receive_checkin_alerts")) {
    await FamilyCheckIn.updateMany({ familyId: consent.familyId, subjectUserId: consent.userId, status: { $in: ["scheduled", "missed"] } }, {
      $pull: { recipientUserIds: consent.grantedToUserId },
    });
  }
  await audit(userId, "family.consent_permissions_updated", String(consent.familyId), userId, consentId, { permissions: input.permissions });
  await enqueueNotification({ eventType: "family.permissions_changed", source: "family-safety", recipients: [consent.grantedToUserId], title: "Family safety permissions changed", message: "A family participant updated the permissions they consent to share. Review the current sharing status in SIMTRACE.", severity: "info", notificationType: "SECURITY_ALERT", idempotencyKey: `family-consent-permissions:${consentId}:${consent.version}` });
  res.json({ permissions: consent.permissions });
}));

router.post("/consents/:consentId/renew", route(async (req, res) => {
  const userId = actor(req);
  const consentId = idParam(req.params.consentId);
  const input = z.object({ expiresAt: z.string().datetime() }).parse(req.body);
  const expiry = new Date(input.expiresAt);
  if (expiry <= new Date() || expiry.getTime() > Date.now() + 90 * 86400000) throw AppError.badRequest("Consent renewal must be within the next 90 days");
  const consent: any = await FamilyConsent.findOne({ _id: consentId, userId, status: "active" });
  if (!consent) throw AppError.notFound("Renewable consent not found");
  consent.expiresAt = expiry;
  await consent.save();
  await audit(userId, "family.consent_renewed", String(consent.familyId), userId, consentId, { expiresAt: expiry.toISOString() });
  res.json({ renewed: true, expiresAt: expiry });
}));

router.post("/consents/:consentId/revoke", route(async (req, res) => {
  const userId = actor(req);
  const consentId = idParam(req.params.consentId);
  const consent: any = await FamilyConsent.findOne({ _id: consentId, userId, status: { $in: ["active", "pending_review"] } });
  if (!consent) throw AppError.notFound("Revocable consent record not found");
  consent.status = "revoked";
  consent.revokedAt = new Date();
  consent.revokedBy = userId;
  await consent.save();
  const linkedMembership: any = await FamilyMembership.findOne({ consentId: consent._id, status: { $in: ["active", "pending_review"] } });
  if (linkedMembership) {
    linkedMembership.status = "revoked"; linkedMembership.permissions = []; linkedMembership.updatedAt = new Date();
    await linkedMembership.save();
    await releaseRelationshipCapacity(String(linkedMembership._id));
  }
  await revokeLocationSharesForConsent(consent, userId);
  await FamilyCheckIn.updateMany({ familyId: consent.familyId, subjectUserId: consent.userId, status: { $in: ["scheduled", "missed"] } }, { $pull: { recipientUserIds: consent.grantedToUserId } });
  await audit(userId, "family.consent_revoked", String(consent.familyId), userId, consentId);
  await enqueueNotification({ eventType: "family.consent_revoked", source: "family-safety", recipients: [consent.grantedToUserId], title: "Family safety consent revoked", message: "A family participant revoked consent. Any related family location sessions and future authorized access have been stopped.", severity: "warning", notificationType: "SECURITY_ALERT", idempotencyKey: `family-consent-revoked:${consentId}` });
  res.json({ revoked: true, futureAccessTerminated: true });
}));

router.post("/memberships/:membershipId/revoke", route(async (req, res) => {
  const userId = actor(req); const membershipId = idParam(req.params.membershipId);
  const membership = await FamilyMembership.findById(membershipId);
  if (!membership || !["active", "pending_review", "pending"].includes(membership.status)) throw AppError.notFound("Active relationship not found");
  const familyId = String(membership.familyId);
  if (membership.userId !== userId) await assertFamilyManager(familyId, userId);
  if (membership.role === "owner") throw AppError.badRequest("Transfer family ownership before closing the owner's membership");
  membership.status = "revoked"; membership.permissions = []; membership.updatedAt = new Date(); await membership.save();
  await releaseRelationshipCapacity(String(membership._id));
  await FamilyCheckIn.updateMany({ familyId: membership.familyId, subjectUserId: membership.userId, status: { $in: ["scheduled", "missed"] } }, { $set: { status: "cancelled" } });
  await FamilyCheckIn.updateMany({ familyId: membership.familyId, recipientUserIds: membership.userId, status: { $in: ["scheduled", "missed"] } }, { $pull: { recipientUserIds: membership.userId } });
  const relatedConsents: any[] = await FamilyConsent.find({ familyId: membership.familyId, $or: [{ userId: membership.userId }, { grantedToUserId: membership.userId }], status: { $in: ["active", "pending_review"] } });
  for (const consent of relatedConsents) {
    await revokeLocationSharesForConsent(consent, userId);
    consent.status = "revoked"; consent.revokedAt = new Date(); consent.revokedBy = userId;
    await consent.save();
  }
  await FamilyInvitation.updateMany({ familyId: membership.familyId, inviteeUserId: membership.userId, status: { $in: ["pending", "pending_review"] } }, { $set: { status: "cancelled" } });
  await audit(userId, "family.relationship_revoked", familyId, membership.userId, membershipId);
  const relatedParties = relatedConsents.map((consent) => consent.userId === membership.userId ? consent.grantedToUserId : consent.userId);
  const recipients = [...new Set([membership.userId, ...relatedParties])].filter((id) => id && id !== userId);
  if (recipients.length) await enqueueNotification({ eventType: "family.relationship_revoked", source: "family-safety", recipients, title: "Family relationship revoked", message: "A family relationship was revoked. Associated permissions and location-sharing sessions have been terminated.", severity: "warning", notificationType: "SECURITY_ALERT", idempotencyKey: `family-relationship-revoked:${membershipId}` });
  res.json({ revoked: true, accessTerminated: true });
}));

router.get("/families/:familyId/check-ins", route(async (req, res) => {
  const userId = actor(req); const familyId = idParam(req.params.familyId);
  await activeMember(familyId, userId);
  const activeConsents = await FamilyConsent.find({
    familyId, grantedToUserId: userId, status: "active", expiresAt: { $gt: new Date() }, permissions: "receive_checkin_alerts",
  }).select("userId").lean();
  const visibleSubjects = [userId, ...activeConsents.map((consent: any) => consent.userId)];
  const checkIns = await FamilyCheckIn.find({ familyId, subjectUserId: { $in: visibleSubjects } }).sort({ expectedAt: -1 }).limit(100).lean();
  res.json({ checkIns });
}));

router.post("/families/:familyId/check-ins", route(async (req, res) => {
  const userId = actor(req); const familyId = idParam(req.params.familyId);
  const input = z.object({ subjectUserId: z.string().refine(Types.ObjectId.isValid), title: z.string().trim().min(2).max(120), expectedAt: z.string().datetime().refine((value) => new Date(value).getTime() > Date.now(), "Expected time must be in the future"), gracePeriodMinutes: z.number().int().min(0).max(1440).default(15), escalationAfterMinutes: z.number().int().min(5).max(1440).default(30) }).parse(req.body);
  const membership = await activeMember(familyId, userId);
  if (input.subjectUserId !== userId && (membership.role !== "owner" && !membership.permissions.includes("manage_dependent_safety"))) throw AppError.forbidden("You cannot schedule check-ins for this member");
  const subjectMembership = await activeMember(familyId, input.subjectUserId);
  if (input.subjectUserId !== userId) {
    const subjectConsent = await FamilyConsent.findOne({
      familyId, userId: input.subjectUserId, grantedToUserId: userId, status: "active",
      expiresAt: { $gt: new Date() }, permissions: "receive_checkin_alerts",
    }).select("_id").lean();
    if (!subjectConsent) throw AppError.forbidden("The family member has not granted active check-in notification consent to you");
  }
  const recipients = await FamilyMembership.find({ familyId, status: "active", permissions: "receive_checkin_alerts" }).select("userId").lean();
  const checkIn = await FamilyCheckIn.create({ familyId, subjectUserId: input.subjectUserId, createdBy: userId, recipientUserIds: recipients.map((r: any) => r.userId), title: input.title, expectedAt: new Date(input.expectedAt), gracePeriodMinutes: input.gracePeriodMinutes, escalationAfterMinutes: input.escalationAfterMinutes });
  await audit(userId, "family.checkin_scheduled", familyId, input.subjectUserId, String(checkIn._id));
  void subjectMembership;
  res.status(201).json({ checkIn });
}));

router.post("/check-ins/:checkInId/confirm", route(async (req, res) => {
  const userId = actor(req); const checkInId = idParam(req.params.checkInId);
  const existing: any = await FamilyCheckIn.findOne({ _id: checkInId, subjectUserId: userId, status: { $in: ["scheduled", "missed"] } });
  if (!existing) throw AppError.notFound("Confirmable check-in not found");
  await activeMember(String(existing.familyId), userId);
  const checkIn = await FamilyCheckIn.findOneAndUpdate({ _id: checkInId, subjectUserId: userId, status: { $in: ["scheduled", "missed"] } },
    { $set: { status: "confirmed", confirmedAt: new Date(), confirmedBy: userId, resolvedAt: new Date() } }, { new: true });
  if (!checkIn) throw AppError.notFound("Confirmable check-in not found");
  const familyId = String(checkIn.familyId);
  await audit(userId, "family.checkin_confirmed", familyId, userId, checkInId);
  const recipients = await FamilyMembership.find({ familyId, userId: { $in: checkIn.recipientUserIds }, status: "active", permissions: "receive_checkin_alerts" }).select("userId").lean();
  await enqueueFamilyEvent({ familyId, eventType: "family.checkin_confirmed", subjectUserId: userId, recipients: recipients.map((r: any) => r.userId), permission: "receive_checkin_alerts", title: "Safety check-in confirmed", message: "A family member has confirmed their safety.", resourceId: checkInId });
  res.json({ checkIn });
}));

router.post("/check-ins/:checkInId/acknowledge", route(async (req, res) => {
  const userId = actor(req);
  const checkInId = idParam(req.params.checkInId);
  // Fetch the check-in by ID, then authorize the caller against its live family relationship and consent.
  const target: any = await FamilyCheckIn.findOne({ _id: checkInId, status: "missed", recipientUserIds: userId });
  if (!target) throw AppError.notFound("A missed check-in assigned to this guardian was not found");
  const membership: any = await FamilyMembership.findOne({ familyId: target.familyId, userId, status: "active", permissions: "receive_checkin_alerts" });
  const consent: any = await FamilyConsent.findOne({
    familyId: target.familyId, userId: String(target.subjectUserId), grantedToUserId: userId,
    status: "active", expiresAt: { $gt: new Date() }, permissions: "receive_checkin_alerts",
  });
  if (!membership || !consent) throw AppError.forbidden("Active guardian permission and subject consent are required");
  const updated = await FamilyCheckIn.findOneAndUpdate({ _id: checkInId, status: "missed", acknowledgedAt: { $exists: false } }, {
    $set: { acknowledgedAt: new Date(), acknowledgedBy: userId },
  }, { new: true });
  if (!updated) throw AppError.badRequest("This check-in has already been acknowledged or resolved");
  await audit(userId, "family.checkin_acknowledged", String(target.familyId), String(target.subjectUserId), checkInId);
  res.json({ acknowledged: true, escalationCancelled: true, acknowledgedAt: updated.acknowledgedAt });
}));

router.post("/safeguarding-reports", route(async (req, res) => {
  const userId = actor(req);
  const input = z.object({ familyId: z.string().optional(), subjectUserId: z.string().optional(), category: z.enum(["unauthorized_access", "coercive_monitoring", "fraudulent_guardian", "relationship_dispute", "other"]), description: z.string().trim().min(20).max(3000) }).parse(req.body);
  if (input.familyId) await activeMember(idParam(input.familyId), userId);
  const report = await SafeguardingReport.create({ ...input, reporterUserId: userId });
  await audit(userId, "family.safeguarding_reported", input.familyId, input.subjectUserId, String(report._id));
  res.status(201).json({ reportId: report._id, status: report.status });
}));

router.get("/admin/pending-reviews", route(async (req, res) => {
  actor(req);
  if (!req.user || !["admin", "super_admin"].includes(String(req.user.role).toLowerCase())) throw AppError.forbidden("Safeguarding reviewer role required");
  const memberships: any[] = await FamilyMembership.find({ status: "pending_review" }).sort({ createdAt: 1 }).limit(100).lean();
  const familyIds = memberships.map((item) => item.familyId);
  const consentIds = memberships.map((item) => item.consentId).filter(Boolean);
  const [families, consents, users]: any[] = await Promise.all([
    Family.find({ _id: { $in: familyIds } }).select("name createdBy").lean(),
    FamilyConsent.find({ _id: { $in: consentIds } }).select("purpose permissions status userId grantedToUserId").lean(),
    User.find({ _id: { $in: memberships.map((item) => item.userId) } }).select("name").lean(),
  ]);
  const familyMap = new Map<string, any>(families.map((item: any) => [String(item._id), item]));
  const consentMap = new Map(consents.map((item: any) => [String(item._id), item]));
  const userMap = new Map(users.map((item: any) => [String(item._id), item.name]));
  res.json({ reviews: memberships.map((item) => ({
    id: String(item._id), familyId: String(item.familyId), familyName: familyMap.get(String(item.familyId))?.name || "Family",
    userId: item.userId, userName: userMap.get(item.userId) || "Family member", role: item.role,
    relationship: item.relationship, permissions: item.permissions, consentId: item.consentId ? String(item.consentId) : null,
    consent: item.consentId ? consentMap.get(String(item.consentId)) || null : null,
  })) });
}));

router.get("/admin/safeguarding-reports", route(async (req, res) => {
  actor(req);
  if (!req.user || !["admin", "super_admin"].includes(String(req.user.role).toLowerCase())) throw AppError.forbidden("Safeguarding reviewer role required");
  const reports = await SafeguardingReport.find({ status: { $in: ["open", "under_review"] } }).sort({ createdAt: 1 }).limit(100).lean();
  res.json({ reports });
}));

router.patch("/admin/safeguarding-reports/:reportId", route(async (req, res) => {
  const userId = actor(req);
  if (!req.user || !["admin", "super_admin"].includes(String(req.user.role).toLowerCase())) throw AppError.forbidden("Safeguarding reviewer role required");
  const reportId = idParam(req.params.reportId);
  const input = z.object({ status: z.enum(["under_review", "resolved", "dismissed"]), reviewNotes: z.string().trim().min(10).max(1000) }).parse(req.body);
  const report: any = await SafeguardingReport.findOneAndUpdate({ _id: reportId, status: { $in: ["open", "under_review"] } }, {
    $set: { status: input.status, reviewedAt: new Date(), reviewedBy: userId },
  }, { new: true });
  if (!report) throw AppError.notFound("Open safeguarding report not found");
  await audit(userId, "family.safeguarding_reviewed", report.familyId ? String(report.familyId) : undefined, report.subjectUserId, reportId, { status: input.status, reviewNotes: input.reviewNotes });
  res.json({ report });
}));

router.get("/families/:familyId/access-history", route(async (req, res) => {
  const userId = actor(req); const familyId = idParam(req.params.familyId);
  await activeMember(familyId, userId);
  const history = await FamilyAccessAudit.find({ familyId, $or: [{ actorUserId: userId }, { subjectUserId: userId }] }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ history });
}));

export default router;
