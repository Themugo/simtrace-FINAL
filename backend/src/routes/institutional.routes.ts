import { Router, RequestHandler, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { Types } from "mongoose";
import { z } from "zod";
import { authenticate, AuthenticatedRequest, authorizeRoles } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { AppError } from "../utils/AppError.js";
import { enqueueNotification } from "../services/notification.service.js";
import { evidenceStorage } from "../services/deviceEvidenceStorage.service.js";
import { malwareScanner } from "../services/deviceEvidenceScanning.service.js";
import { getTelecomProviderAdapter, UnconfiguredTelecomAdapter } from "../services/telecom/provider-adapter.js";
import { User } from "../../db/index.js";
import { AuditLog } from "../models/auditLog.model.js";
import { InstitutionalPartner, InstitutionalMember, InstitutionalAgreement, InstitutionalScopeGrant, InstitutionalAuthorization, InstitutionalLegalAuthority, InstitutionalAccessRequest, InstitutionalComplianceCase, InstitutionalEvidence, TelecomProviderIntegration, InstitutionalAuditEvent } from "../models/institutional.model.js";
import { InstitutionalBranch } from "../models/businessCommercial.model.js";
import { canAssignInstitutionalRole, validateInstitutionalRolePermissions } from "../services/federation/institutional-role-policy.js";

const router = Router();
router.use(authenticate, requirePersistedAccount);
type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
const route = (fn: Handler): RequestHandler => (req, res, next) => { void fn(req as AuthenticatedRequest, res, next).catch(next); };
const actor = (req: AuthenticatedRequest) => { if (!req.user?.id) throw AppError.unauthorized(); return req.user.id; };
const adminRoles = ["admin", "super_admin"];
const isAdmin = (req: AuthenticatedRequest) => adminRoles.includes(String(req.user?.role || ""));
const objectId = (id: string) => { if (!Types.ObjectId.isValid(id)) throw AppError.notFound("Resource not found"); return new Types.ObjectId(id); };
const scopeKeys = ["account.verify", "device.identifier.verify", "safeguarding.report.submit", "safeguarding.case.status", "notification.send"] as const;
const scopeCatalogue = [
  { scope: "account.verify", label: "Verify account existence", category: "account", sensitivity: "low", requiresSubjectAuthorization: true, description: "Return a minimal yes/no account match; no profile data." },
  { scope: "device.identifier.verify", label: "Verify submitted device identifier", category: "device", sensitivity: "moderate", requiresSubjectAuthorization: true, description: "Validate a submitted identifier only where a verified data source is configured." },
  { scope: "safeguarding.report.submit", label: "Submit safeguarding concern", category: "safeguarding", sensitivity: "high", requiresSubjectAuthorization: false, description: "Submit a concern for SIMTRACE review; does not grant access to family records." },
  { scope: "safeguarding.case.status", label: "Receive permitted case status", category: "safeguarding", sensitivity: "high", requiresSubjectAuthorization: true, description: "Receive only an explicitly authorized status acknowledgement." },
  { scope: "notification.send", label: "Send institutional notification", category: "notifications", sensitivity: "moderate", requiresSubjectAuthorization: true, description: "Send a narrowly scoped, approved notification." },
];
async function audit(req: AuthenticatedRequest, action: string, resourceType: string, resourceId?: string, partnerId?: string, outcome: "allowed" | "denied" | "recorded" = "recorded", reasonCode?: string, metadata: Record<string, unknown> = {}) {
  const actorUserId = actor(req);
  await InstitutionalAuditEvent.create({ actorUserId, action, resourceType, resourceId, partnerId, outcome, reasonCode, metadata, ipAddress: req.ip, userAgent: req.headers["user-agent"] });
  await AuditLog.create({ userId: actorUserId, action: `institutional.${action}`, resource: resourceType, resourceId, ipAddress: req.ip, deviceInfo: req.headers["user-agent"], metadata: { partnerId, outcome, reasonCode } });
}
function hasCurrentInstitutionVerification(partner: any, now = new Date()) {
  return partner?.verificationStatus === "verified" && partner?.verificationExpiresAt instanceof Date && partner.verificationExpiresAt > now;
}
function hasActiveInstitution(partner: any, now = new Date()) {
  return partner?.status === "active" && hasCurrentInstitutionVerification(partner, now);
}
async function memberPartner(req: AuthenticatedRequest, partnerId: string, requireActive = false) {
  const partner: any = await InstitutionalPartner.findById(objectId(partnerId));
  if (!partner) throw AppError.notFound("Institution not found");
  const uid = actor(req);
  const membershipRecord = await InstitutionalMember.findOne({ partnerId: partner._id, userId: uid }).select("status").lean() as any;
  const member = membershipRecord?.status === "active";
  // Backward-compatible owner access only; never fall back for a suspended/removed membership.
  const legacyOwner = !membershipRecord && (partner.ownerUserIds?.includes(uid) || partner.createdBy === uid);
  if (!member && !legacyOwner && !isAdmin(req)) throw AppError.forbidden("Institution membership required");
  if (requireActive && !hasActiveInstitution(partner)) throw AppError.forbidden("Institution must be currently verified and active");
  return partner;
}
async function visiblePartnerIds(userId: string) {
  const [memberships, ownerIds] = await Promise.all([
    InstitutionalMember.find({ userId }).select("partnerId status").lean(),
    InstitutionalPartner.find({ $or: [{ createdBy: userId }, { ownerUserIds: userId }] }).distinct("_id"),
  ]);
  const knownMemberships = new Map(memberships.map((item: any) => [String(item.partnerId), item.status]));
  const activeIds = memberships.filter((item: any) => item.status === "active").map((item: any) => String(item.partnerId));
  const legacyOwnerIds = ownerIds.map(String).filter((id: string) => !knownMemberships.has(id));
  return [...new Set([...activeIds, ...legacyOwnerIds])].map(objectId);
}
async function requestVisiblePartnerIds(userId: string) {
  const [memberships, ownerIds] = await Promise.all([
    InstitutionalMember.find({ userId, status: "active" }).select("partnerId role permissions").lean(),
    InstitutionalPartner.find({ $or: [{ createdBy: userId }, { ownerUserIds: userId }] }).distinct("_id"),
  ]);
  const known = new Set(memberships.map((m: any) => String(m.partnerId)));
  const allowed = memberships.filter((m: any) => ["owner", "institution_admin"].includes(m.role) || m.permissions?.includes("request.read") || m.permissions?.includes("request.submit")).map((m: any) => String(m.partnerId));
  const legacyOwners = ownerIds.map(String).filter((id: string) => !known.has(id));
  return [...new Set([...allowed, ...legacyOwners])].map(objectId);
}
async function requireInstitutionRoles(partnerId: any, userId: string, roles: string[], permission?: string) {
  const member: any = await InstitutionalMember.findOne({ partnerId, userId, status: "active" }).lean();
  if (!member || !roles.includes(member.role)) throw AppError.forbidden("Your institutional role does not permit this action");
  if (permission && !["owner", "institution_admin"].includes(member.role) && !member.permissions?.includes(permission)) throw AppError.forbidden(`Institutional permission ${permission} is required`);
  return member;
}
function institutionalEvidenceReference(evidenceId: string) { return `private://institutional-evidence/${evidenceId}`; }
async function requireInstitutionalEvidence(partnerId: any, reference: string) {
  const match = reference.match(/^private:\/\/institutional-evidence\/([a-f0-9]{24})$/i);
  if (!match) throw AppError.badRequest("Use a completed private SIMTRACE institutional evidence reference");
  const evidence: any = await InstitutionalEvidence.findOne({ _id: objectId(match[1]), partnerId, status: "available", malwareScanStatus: "clean" }).lean();
  if (!evidence) throw AppError.forbidden("Institutional evidence must belong to this partner and pass integrity and malware checks before use");
  return evidence;
}
async function assertCurrentPartnerEvidence(partner: any) {
  const references = (partner?.verificationEvidence || []).map((item: any) => item.reference).filter(Boolean);
  if (!references.length) throw AppError.forbidden("At least one clean, private institutional verification document must remain available");
  let valid = 0;
  for (const reference of references) { try { await requireInstitutionalEvidence(partner._id, reference); valid += 1; } catch { /* another clean document may still satisfy the verification record */ } }
  if (!valid) throw AppError.forbidden("No clean verification evidence remains available for this institution");
}
async function assertAgreementEvidence(partnerId: any, agreement: any) {
  if (!agreement?.documentReference) throw AppError.forbidden("Agreement document evidence is missing");
  await requireInstitutionalEvidence(partnerId, agreement.documentReference);
  if (!agreement.institutionalSignatory?.evidenceReference || !agreement.simtraceSignatory?.evidenceReference) throw AppError.forbidden("Both parties' executed signature evidence is required");
  await requireInstitutionalEvidence(partnerId, agreement.institutionalSignatory.evidenceReference);
  await requireInstitutionalEvidence(partnerId, agreement.simtraceSignatory.evidenceReference);
}
async function activeGrant(partnerId: any, scope: string) {
  const now = new Date();
  const partner: any = await InstitutionalPartner.findById(partnerId).lean();
  if (!hasActiveInstitution(partner, now)) throw AppError.forbidden("Institution verification or operational status is not current");
  await assertCurrentPartnerEvidence(partner);
  const grant: any = await InstitutionalScopeGrant.findOne({ partnerId, scope, status: "active", validFrom: { $lte: now }, $or: [{ validUntil: null }, { validUntil: { $gt: now } }] }).lean();
  if (!grant) throw AppError.forbidden("No active agreement-backed grant exists for this scope");
  const agreement: any = await InstitutionalAgreement.findOne({ _id: grant.agreementId, partnerId, status: "active", effectiveAt: { $lte: now }, expiresAt: { $gt: now } }).lean();
  if (!agreement) throw AppError.forbidden("The agreement backing this scope is not active");
  const permittedCategories: Record<string, string[]> = {
    "account.verify": ["data_sharing", "lawful_request"],
    "device.identifier.verify": ["telecom_integration", "data_sharing", "lawful_request"],
    "safeguarding.report.submit": ["safeguarding"],
    "safeguarding.case.status": ["safeguarding"],
    "notification.send": ["technical_integration", "partnership"],
  };
  if (!(permittedCategories[scope] || []).includes(agreement.category)) throw AppError.forbidden("Agreement category does not authorize this access scope");
  await assertAgreementEvidence(partner._id, agreement);
  return { grant, agreement };
}
async function validateAccessRequest(partner: any, input: any) {
  for (const reference of (input.evidenceReferences || [])) await requireInstitutionalEvidence(partner._id, reference);
  const targetId = objectId(input.targetUserId);
  if (!await User.exists({ _id: targetId })) throw AppError.notFound("Target SIMTRACE account not found");
  const { grant, agreement } = await activeGrant(partner._id, input.scope);
  if (!(agreement.permittedPurposes || []).some((allowed: string) => allowed.trim().toLowerCase() === input.purpose.trim().toLowerCase())) throw AppError.forbidden("Request purpose is not listed in the executed agreement");
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const requestsToday = await InstitutionalAccessRequest.countDocuments({ partnerId: partner._id, scope: input.scope, createdAt: { $gte: dayStart }, status: { $in: ["submitted", "authorization_review", "legal_review", "more_information_required", "approved", "completed"] } });
  if (requestsToday >= grant.maxRequestsPerDay) throw AppError.forbidden("Daily scope grant request limit has been reached");
  if (input.purpose.trim().toLowerCase() !== String(grant.purpose).trim().toLowerCase()) throw AppError.forbidden("Request purpose must exactly match the approved scope purpose");
  const scopeMeta = scopeCatalogue.find(item => item.scope === input.scope);
  if (!scopeMeta) throw AppError.badRequest("Unknown institutional access scope");
  let authorizationId: any;
  let supportingAuthority: any;
  if (scopeMeta.requiresSubjectAuthorization && !input.legalAuthorityId) {
    if (!input.authorizationId) throw AppError.forbidden("Subject authorization or verified legal authority is required for this scope");
    const authorization: any = await InstitutionalAuthorization.findOne({ _id: objectId(input.authorizationId), partnerId: partner._id, subjectUserId: input.targetUserId, status: "active", scopes: input.scope, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).lean();
    if (!authorization) throw AppError.forbidden("No active subject authorization covers this request");
    authorizationId = authorization._id;
    if (authorization.legalAuthorityId) {
      supportingAuthority = await InstitutionalLegalAuthority.findOne({ _id: authorization.legalAuthorityId, partnerId: partner._id, targetUserId: input.targetUserId, verificationStatus: "verified", authorizedScopes: input.scope, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).lean();
      if (!supportingAuthority) throw AppError.forbidden("The legal authority supporting this authorization is no longer valid for this target and scope");
      await requireInstitutionalEvidence(partner._id, supportingAuthority.evidenceReference);
    }
  }
  let legalAuthority: any;
  if (input.legalAuthorityId) {
    legalAuthority = await InstitutionalLegalAuthority.findOne({ _id: objectId(input.legalAuthorityId), partnerId: partner._id, verificationStatus: "verified", $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).lean();
    if (!legalAuthority || legalAuthority.targetUserId !== input.targetUserId || !legalAuthority.authorizedScopes?.includes(input.scope)) throw AppError.forbidden("Legal authority has not been verified, has expired, or does not cover this target and scope");
    if (legalAuthority.issuedAt && legalAuthority.issuedAt > new Date()) throw AppError.forbidden("Legal authority is not yet effective");
    await requireInstitutionalEvidence(partner._id, legalAuthority.evidenceReference);
  }
  const effectiveAuthority = legalAuthority || supportingAuthority;
  if (input.urgency === "emergency" && (!effectiveAuthority || effectiveAuthority.authorityType !== "emergency_basis")) throw AppError.forbidden("Emergency requests require a verified emergency-basis authority record");
  return { authorizationId, legalAuthorityId: effectiveAuthority?._id, confidential: Boolean(effectiveAuthority?.confidentialityRequired), grant };
}

router.get("/scopes", route(async (_req, res) => { res.json({ scopes: scopeCatalogue }); }));
router.get("/dashboard", route(async (req, res) => {
  const uid = actor(req);
  const filter = isAdmin(req) ? {} : { _id: { $in: await visiblePartnerIds(uid) } };
  const partnerQuery: any = InstitutionalPartner.find(filter);
  if (!isAdmin(req)) partnerQuery.select("legalName category country jurisdiction website officialEmail registrationNumber officialPhone address verificationStatus verificationExpiresAt status suspensionReason agreementStatus integrationStatus createdAt updatedAt");
  const partners: any[] = await partnerQuery.sort({ updatedAt: -1 }).lean();
  const ids = partners.map(p => p._id);
  const requestIds = isAdmin(req) ? ids : await requestVisiblePartnerIds(uid);
  let dashboardAgreements: any = InstitutionalAgreement.find({ partnerId: { $in: ids } });
  if (!isAdmin(req)) dashboardAgreements = dashboardAgreements.select("-documentReference -documentSha256 -institutionalSignatory.evidenceReference -simtraceSignatory.evidenceReference");
  const [agreements, requests, grants, providers, authorities, complianceCases] = await Promise.all([
    dashboardAgreements.lean(),
    InstitutionalAccessRequest.find({ partnerId: { $in: requestIds } }).sort({ createdAt: -1 }).limit(20).lean(),
    InstitutionalScopeGrant.find({ partnerId: { $in: ids } }).lean(),
    isAdmin(req) ? TelecomProviderIntegration.find().select("-sandboxSecretRef -productionSecretRef -webhookSecretRef").lean() : TelecomProviderIntegration.find({ partnerId: { $in: ids } }).select("partnerId providerCode displayName country onboardingStatus approvedProducts lastHealthCheckAt lastHealthStatus").lean(),
    isAdmin(req) ? InstitutionalLegalAuthority.find({ verificationStatus: { $in: ["submitted", "under_review", "verified"] } }).sort({ createdAt: -1 }).limit(100).lean() : Promise.resolve([]),
    isAdmin(req) ? InstitutionalComplianceCase.find({ status: { $in: ["submitted", "triage", "under_review", "more_information_required", "escalated", "overdue"] } }).sort({ createdAt: -1 }).limit(100).lean() : Promise.resolve([]),
  ]);
  res.json({ partners, agreements, requests, grants, providers, authorities, complianceCases, counts: { partners: partners.length, verified: partners.filter(p => p.verificationStatus === "verified").length, activeAgreements: agreements.filter((a: any) => a.status === "active").length, pendingRequests: requests.filter(q => ["submitted", "authorization_review", "legal_review"].includes(q.status)).length } });
}));

router.post("/partners", route(async (req, res) => {
  const uid = actor(req);
  const input = z.object({ legalName: z.string().trim().min(2).max(180), displayName: z.string().trim().max(120).optional(), category: z.enum(["telecom", "education", "corporate", "repair_center", "safeguarding", "law_enforcement", "emergency_response", "other"]), country: z.string().length(2).default("KE"), jurisdiction: z.string().min(2).max(12).default("KE"), registrationNumber: z.string().max(100).optional(), website: z.string().url().optional(), officialEmail: z.string().email().optional(), phone: z.string().max(40).optional(), registeredAddress: z.string().max(500).optional() }).parse(req.body);
  const partner = await InstitutionalPartner.create({ ...input, createdBy: uid, ownerUserIds: [uid], memberUserIds: [uid], verificationStatus: "submitted", status: "pending" });
  await InstitutionalMember.create({ partnerId: partner._id, userId: uid, role: "owner", permissions: ["institution.manage", "agreement.manage", "request.submit", "staff.manage"], status: "active", invitedBy: uid, joinedAt: new Date() });
  await audit(req, "partner.created", "partner", String(partner._id), String(partner._id));
  await enqueueNotification({ eventType: "institutional.partner_submitted", source: "institutional", recipients: [uid], title: "Institutional application submitted", message: "Your institutional verification application has been received. Integration access remains disabled pending review.", severity: "info", resourceId: String(partner._id), resourceUrl: "/institutional", idempotencyKey: `institutional-partner-submitted:${String(partner._id)}` });
  res.status(201).json({ partner });
}));
router.get("/partners", route(async (req, res) => {
  const uid = actor(req); const filter = isAdmin(req) ? {} : { _id: { $in: await visiblePartnerIds(uid) } };
  const partnerQuery: any = InstitutionalPartner.find(filter);
  if (!isAdmin(req)) partnerQuery.select("legalName category country jurisdiction website officialEmail registrationNumber officialPhone address verificationStatus verificationExpiresAt status suspensionReason agreementStatus integrationStatus createdAt updatedAt");
  const partners = await partnerQuery.sort({ createdAt: -1 }).lean(); res.json({ partners });
}));
router.get("/partners/:partnerId", route(async (req, res) => {
  const partner = await memberPartner(req, req.params.partnerId);
  const membership: any = await InstitutionalMember.findOne({ partnerId: partner._id, userId: actor(req), status: "active" }).select("role").lean();
  const canViewSensitiveEvidence = isAdmin(req) || ["owner", "institution_admin", "compliance_officer"].includes(String(membership?.role || ""));
  let agreementQuery: any = InstitutionalAgreement.find({ partnerId: partner._id }).sort({ createdAt: -1 });
  const canReadRequests = isAdmin(req) || ["owner", "institution_admin"].includes(String(membership?.role || "")) || membership?.permissions?.includes("request.read") || membership?.permissions?.includes("request.submit") || partner.createdBy === actor(req);
  let requestQuery: any = InstitutionalAccessRequest.find(canReadRequests ? { partnerId: partner._id } : { partnerId: partner._id, requestedBy: actor(req) }).sort({ createdAt: -1 }).limit(50);
  let authorityQuery: any = InstitutionalLegalAuthority.find({ partnerId: partner._id });
  if (!canViewSensitiveEvidence) {
    agreementQuery = agreementQuery.select("-documentReference -documentSha256 -institutionalSignatory.evidenceReference -simtraceSignatory.evidenceReference");
    requestQuery = requestQuery.select("-evidenceReferences -authorizationId -legalAuthorityId -resultSummary");
    authorityQuery = authorityQuery.select("-evidenceReference -reviewNotes -reviewedBy");
  }
  let staffQuery: any = InstitutionalMember.find({ partnerId: partner._id, status: { $ne: "removed" } });
  if (!canViewSensitiveEvidence) staffQuery = staffQuery.select("role status");
  const [agreements, grants, requests, authorities, staff] = await Promise.all([
    agreementQuery.lean(),
    InstitutionalScopeGrant.find({ partnerId: partner._id }).lean(),
    requestQuery.lean(),
    authorityQuery.lean(),
    staffQuery.lean(),
  ]);
  const partnerView: any = partner.toObject ? partner.toObject() : { ...partner };
  if (!canViewSensitiveEvidence) { delete partnerView.verificationEvidence; delete partnerView.verificationReviewNotes; delete partnerView.ownerUserIds; delete partnerView.memberUserIds; delete partnerView.createdBy; }
  res.json({ partner: partnerView, agreements, grants, requests, authorities, staff });
}));
router.get("/partners/:partnerId/staff", route(async (req, res) => {
  const partner = await memberPartner(req, req.params.partnerId);
  const staff = await InstitutionalMember.find({ partnerId: partner._id, status: { $ne: "removed" } }).select("userId email role permissions branchIds status invitedBy joinedAt createdAt").lean();
  res.json({ staff });
}));
router.post("/partners/:partnerId/staff", route(async (req, res) => {
  const partner = await memberPartner(req, req.params.partnerId);
  const uid = actor(req);
  const owner = await InstitutionalMember.findOne({ partnerId: partner._id, userId: uid, status: "active", role: { $in: ["owner", "institution_admin"] } });
  if (!owner && !isAdmin(req)) throw AppError.forbidden("Institution administrator permission required");
  const input = z.object({ userId: z.string().min(3), email: z.string().email().optional(), role: z.enum(["institution_admin", "security_admin", "operations_manager", "request_officer", "compliance_officer", "technical_integration_admin", "investigator", "claims_officer", "auditor", "viewer"]), permissions: z.array(z.enum(["institution.read", "institution.manage", "agreement.read", "agreement.manage", "request.submit", "request.read", "staff.manage", "integration.read", "legal_authority.submit", "evidence.manage", "integration.manage", "security.manage", "audit.read", "case.read", "claims.read", "claims.update", "business.inspection.create", "business.inspection.read", "business.verification.execute", "business.report.generate", "business.report.read", "business.case.read", "business.case.resolve", "business.usage.read", "business.staff.manage", "business.audit.read", "business.branch.read", "business.branch.manage", "repair.jobs.read", "repair.jobs.create", "repair.jobs.update", "repair.jobs.diagnose", "repair.jobs.quote", "repair.branch.read", "repair.branch.manage", "business.customer.read", "business.customer.create", "business.transaction.read", "business.transaction.create", "business.inventory.read", "business.inventory.manage", "business.inventory.move", "business.suppliers.read", "business.suppliers.manage", "business.purchase_orders.read", "business.purchase_orders.create", "business.purchase_orders.approve", "business.purchase_orders.manage", "business.purchase_orders.receive", "business.stock_transfers.read", "business.stock_transfers.create", "business.stock_transfers.approve", "business.stock_transfers.dispatch", "business.stock_transfers.receive"])).max(50).default([]), branchIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).max(50).default([]) }).parse(req.body);
  if (!isAdmin(req) && !canAssignInstitutionalRole(String(owner?.role || ""), input.role)) throw AppError.forbidden("Your institutional role cannot assign the requested role");
  const permissionCheck = validateInstitutionalRolePermissions(input.role, input.permissions);
  if (!permissionCheck.valid) throw AppError.forbidden(`Permissions exceed the ${input.role} role policy: ${permissionCheck.rejected.join(", ")}`);
  if (input.userId === uid && input.role !== "institution_admin") throw AppError.badRequest("Owner cannot demote themselves through staff invitation");
  if (input.branchIds.length) { const validBranches = await InstitutionalBranch.countDocuments({ _id: { $in: input.branchIds.map(objectId) }, organizationId: partner._id, status: "active" }); if (validBranches !== input.branchIds.length) throw AppError.badRequest("One or more selected branches are invalid or inactive"); }
  const existingMembership: any = await InstitutionalMember.findOne({ partnerId: partner._id, userId: input.userId }).lean();
  if (existingMembership?.role === "owner") throw AppError.forbidden("An existing organization owner cannot be overwritten by an invitation");
  if (existingMembership && ["active","suspended"].includes(existingMembership.status)) throw new AppError("Existing membership must be changed through staff management, not reinvited",409,"MEMBERSHIP_ALREADY_EXISTS");
  const invitedUser: any = await User.findById(objectId(input.userId)).select("email").lean();
  if (!invitedUser) throw AppError.badRequest("Staff member must have an existing SIMTRACE account");
  if (input.email && String(invitedUser.email || "").toLowerCase() !== input.email.toLowerCase()) throw AppError.forbidden("Invitation email must match the existing SIMTRACE account identity");
  const staff = await InstitutionalMember.findOneAndUpdate({ partnerId: partner._id, userId: input.userId }, { $set: { email: input.email || invitedUser.email, role: input.role, permissions: input.permissions, branchIds: input.branchIds, status: "invited", invitedBy: uid, inviteExpiresAt: new Date(Date.now() + 7 * 86400000), joinedAt: null } }, { upsert: true, new: true, runValidators: true });
  await audit(req, "staff.invited", "institutional_member", String(staff._id), String(partner._id));
  await enqueueNotification({ eventType: "institutional.staff_invited", source: "institutional", recipients: [input.userId], title: "Institutional workspace invitation", message: "You have been invited to join an institutional workspace. Sign in to review and accept the invitation.", severity: "info", resourceId: String(staff._id), resourceUrl: "/institutional", idempotencyKey: `institutional-staff-invite:${String(staff._id)}` });
  res.status(201).json({ staff });
}));
router.get("/staff/invitations/mine", route(async (req, res) => {
  const invitations = await InstitutionalMember.find({ userId: actor(req), status: "invited", inviteExpiresAt: { $gt: new Date() } }).populate("partnerId", "legalName category").sort({ createdAt: -1 }).lean();
  res.json({ invitations });
}));
router.post("/staff/:memberId/accept", route(async (req, res) => {
  const uid = actor(req); const member: any = await InstitutionalMember.findOne({ _id: objectId(req.params.memberId), userId: uid, status: "invited", inviteExpiresAt: { $gt: new Date() } });
  if (!member) throw AppError.notFound("Pending institutional invitation not found or expired");
  const partner: any = await InstitutionalPartner.findOne({ _id: member.partnerId, status: { $nin: ["suspended", "terminated"] } }).select("_id").lean();
  if (!partner) throw AppError.forbidden("The inviting organization is suspended or unavailable");
  const accepted = await InstitutionalMember.findOneAndUpdate({ _id: member._id, userId: uid, status: "invited", inviteExpiresAt: { $gt: new Date() } }, { $set: { status: "active", joinedAt: new Date() } }, { new: true });
  if (!accepted) throw new AppError("Invitation was already accepted, revoked or expired",409,"INVITATION_NOT_PENDING");
  await InstitutionalPartner.updateOne({ _id: member.partnerId }, { $addToSet: { memberUserIds: uid } });
  await audit(req, "staff.invitation_accepted", "institutional_member", String(member._id), String(member.partnerId)); res.json({ staff: accepted });
}));

router.patch("/partners/:partnerId/staff/:memberId", route(async (req, res) => {
  const partner = await memberPartner(req, req.params.partnerId); const uid = actor(req);
  const owner = await InstitutionalMember.findOne({ partnerId: partner._id, userId: uid, status: "active", role: { $in: ["owner", "institution_admin"] } });
  if (!owner && !isAdmin(req)) throw AppError.forbidden("Institution administrator permission required");
  const input = z.object({ role: z.enum(["institution_admin", "security_admin", "operations_manager", "request_officer", "compliance_officer", "technical_integration_admin", "investigator", "claims_officer", "auditor", "viewer"]).optional(), permissions: z.array(z.string().max(80)).max(30).optional(), branchIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).max(50).optional(), status: z.enum(["active", "suspended", "removed"]).optional() }).strict().parse(req.body);
  if (input.branchIds) { const validBranches = await InstitutionalBranch.countDocuments({ _id: { $in: input.branchIds.map(objectId) }, organizationId: partner._id, status: "active" }); if (validBranches !== input.branchIds.length) throw AppError.badRequest("One or more selected branches are invalid or inactive"); }
  const member: any = await InstitutionalMember.findOne({ _id: objectId(req.params.memberId), partnerId: partner._id }); if (!member) throw AppError.notFound("Institution staff member not found");
  if (input.role && !isAdmin(req) && !canAssignInstitutionalRole(String(owner?.role || ""), input.role)) throw AppError.forbidden("Your institutional role cannot assign the requested role");
  if (input.permissions) { const permissionCheck = validateInstitutionalRolePermissions(input.role || String(member.role), input.permissions); if (!permissionCheck.valid) throw AppError.forbidden(`Permissions exceed the assigned role policy: ${permissionCheck.rejected.join(", ")}`); }
  if (member.role === "owner" && ((input.status && input.status !== "active") || input.role)) throw AppError.forbidden("Transfer ownership through the governed ownership process before changing an owner membership");
  if (member.status === "invited" && input.status === "active") throw AppError.forbidden("Invited staff must accept their own invitation");
  Object.assign(member, input); await member.save();
  if (input.status === "removed") { partner.memberUserIds = partner.memberUserIds.filter((id: string) => id !== member.userId); await partner.save(); }
  await audit(req, "staff.updated", "institutional_member", String(member._id), String(partner._id)); res.json({ staff: member });
}));

router.post("/partners/:partnerId/evidence/upload-intent", route(async (req, res) => {
  const partner: any = await memberPartner(req, req.params.partnerId);
  if (!isAdmin(req)) await requireInstitutionRoles(partner._id, actor(req), ["owner", "institution_admin", "compliance_officer"], "evidence.manage");
  const input = z.object({ evidenceType: z.enum(["institution_registration", "licence", "agreement", "signature", "legal_authority", "request_supporting", "compliance_resolution", "incident_supporting", "other"]), originalName: z.string().trim().min(1).max(180).regex(/^[^/\\\u0000-\u001f\u007f]+$/), mimeType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]), sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024), sha256: z.string().regex(/^[a-f0-9]{64}$/i) }).strict().parse(req.body);
  const idempotencyKey = String(req.get("Idempotency-Key") || "").trim();
  if (idempotencyKey.length < 12 || idempotencyKey.length > 128) throw AppError.badRequest("A 12–128 character Idempotency-Key header is required.");
  const replay: any = await InstitutionalEvidence.findOne({ partnerId: partner._id, submittedBy: actor(req), idempotencyKey }).select("+idempotencyKey +providerObjectKey +sha256");
  if (replay) {
    const same = replay.evidenceType === input.evidenceType && replay.originalName === input.originalName && replay.mimeType === input.mimeType && replay.sizeBytes === input.sizeBytes && replay.sha256.toLowerCase() === input.sha256.toLowerCase();
    if (!same) throw new AppError("Idempotency-Key was already used for different institutional evidence.", 409, "IDEMPOTENCY_KEY_CONFLICT");
    if (replay.status === "upload_pending") {
      const intent = await evidenceStorage.createPrivateUpload({ namespace: "institutional", ownerId: String(partner._id), evidenceId: String(replay._id), mimeType: replay.mimeType, sizeBytes: replay.sizeBytes });
      if (intent.objectKey !== replay.providerObjectKey) throw new AppError("Storage provider did not return the original evidence object for this retry.", 409, "EVIDENCE_UPLOAD_REPLAY_CONFLICT");
      res.json({ evidenceId: String(replay._id), evidenceReference: institutionalEvidenceReference(String(replay._id)), uploadUrl: intent.uploadUrl, expiresAt: intent.expiresAt, requiredHeaders: intent.requiredHeaders || {}, replayed: true }); return;
    }
    res.json({ evidenceId: String(replay._id), evidenceReference: institutionalEvidenceReference(String(replay._id)), status: replay.status, replayed: true }); return;
  }
  const evidenceId = new Types.ObjectId();
  const intent = await evidenceStorage.createPrivateUpload({ namespace: "institutional", ownerId: String(partner._id), evidenceId: String(evidenceId), mimeType: input.mimeType, sizeBytes: input.sizeBytes });
  await InstitutionalEvidence.create({ _id: evidenceId, partnerId: partner._id, submittedBy: actor(req), evidenceType: input.evidenceType, provider: intent.provider, providerObjectKey: intent.objectKey, originalName: input.originalName, mimeType: input.mimeType, sizeBytes: input.sizeBytes, sha256: input.sha256, idempotencyKey, status: "upload_pending", malwareScanStatus: "pending" });
  await audit(req, "evidence.upload_intent_created", "institutional_evidence", String(evidenceId), String(partner._id), "recorded", undefined, { evidenceType: input.evidenceType, mimeType: input.mimeType, sizeBytes: input.sizeBytes, sha256: input.sha256 });
  res.status(201).json({ evidenceId: String(evidenceId), evidenceReference: institutionalEvidenceReference(String(evidenceId)), uploadUrl: intent.uploadUrl, expiresAt: intent.expiresAt, requiredHeaders: intent.requiredHeaders || {} });
}));
router.post("/partners/:partnerId/evidence/:evidenceId/complete", route(async (req, res) => {
  const partner: any = await memberPartner(req, req.params.partnerId);
  const evidence: any = await InstitutionalEvidence.findOne({ _id: objectId(req.params.evidenceId), partnerId: partner._id, submittedBy: actor(req), status: "upload_pending" }).select("+providerObjectKey +sha256");
  if (!evidence) throw AppError.notFound("Pending institutional evidence upload not found");
  const stored = await evidenceStorage.verifyPrivateObject({ objectKey: evidence.providerObjectKey, expectedSha256: evidence.sha256, expectedSizeBytes: evidence.sizeBytes, expectedMimeType: evidence.mimeType });
  if (stored.sha256.toLowerCase() !== evidence.sha256.toLowerCase() || stored.sizeBytes !== evidence.sizeBytes) {
    evidence.status = "integrity_failed"; evidence.malwareScanStatus = "not_configured"; await evidence.save();
    await audit(req, "evidence.integrity_failed", "institutional_evidence", String(evidence._id), String(partner._id), "denied");
    throw new AppError("Uploaded institutional evidence failed its integrity check.", 422, "EVIDENCE_INTEGRITY_FAILED");
  }
  evidence.status = "scan_pending"; evidence.malwareScanStatus = "pending"; await evidence.save();
  let scan: any;
  try { scan = await malwareScanner.scanPrivateObject({ provider: evidence.provider, objectKey: evidence.providerObjectKey, sha256: evidence.sha256 }); }
  catch (error) { evidence.malwareScan = { ...(evidence.malwareScan || {}), provider: malwareScanner.name, status: "unavailable", failureReason: error instanceof Error ? error.message.slice(0, 300) : "Scanner failure", retryCount: (evidence.malwareScan?.retryCount || 0) + 1 }; await evidence.save(); await audit(req, "evidence.scan_unavailable", "institutional_evidence", String(evidence._id), String(partner._id), "denied"); throw error; }
  evidence.status = scan.status === "clean" ? "available" : "rejected"; evidence.malwareScanStatus = scan.status; evidence.malwareScan = { provider: malwareScanner.name, version: scan.version, scannedAt: scan.scannedAt, status: scan.status, detection: scan.signature, retryCount: evidence.malwareScan?.retryCount || 0, correlationId: scan.correlationId }; await evidence.save();
  await audit(req, scan.status === "clean" ? "evidence.scan_clean" : "evidence.scan_infected", "institutional_evidence", String(evidence._id), String(partner._id), scan.status === "clean" ? "allowed" : "denied", undefined, { scanEngine: scan.engine, correlationId: scan.correlationId });
  res.json({ evidenceId: String(evidence._id), evidenceReference: institutionalEvidenceReference(String(evidence._id)), status: evidence.status, malwareScanStatus: evidence.malwareScanStatus, scannedAt: scan.scannedAt });
}));
router.get("/partners/:partnerId/evidence", route(async (req, res) => {
  const partner: any = await memberPartner(req, req.params.partnerId);
  const evidence = await InstitutionalEvidence.find({ partnerId: partner._id, status: { $ne: "deleted" } }).select("-providerObjectKey -idempotencyKey -sha256").sort({ createdAt: -1 }).limit(100).lean();
  res.json({ evidence: evidence.map((item: any) => ({ ...item, evidenceReference: institutionalEvidenceReference(String(item._id)) })) });
}));
router.post("/partners/:partnerId/evidence/:evidenceId/download", route(async (req, res) => {
  const partner: any = await memberPartner(req, req.params.partnerId);
  if (!isAdmin(req)) await requireInstitutionRoles(partner._id, actor(req), ["owner", "institution_admin", "compliance_officer"], "evidence.manage");
  const evidence: any = await InstitutionalEvidence.findOne({ _id: objectId(req.params.evidenceId), partnerId: partner._id, status: "available", malwareScanStatus: "clean" }).select("+providerObjectKey");
  if (!evidence) throw AppError.notFound("Clean institutional evidence is unavailable");
  const signed = await evidenceStorage.createPrivateDownload({ objectKey: evidence.providerObjectKey, expiresInSeconds: 60 });
  await audit(req, "evidence.download_authorized", "institutional_evidence", String(evidence._id), String(partner._id));
  res.json({ downloadUrl: signed.downloadUrl, expiresAt: signed.expiresAt });
}));
router.get("/admin/evidence/health", authorizeRoles(...adminRoles), route(async (_req, res) => {
  const [storage, scanner] = await Promise.all([evidenceStorage.healthCheck(), malwareScanner.healthCheck()]);
  res.json({ storage, scanner, canAcceptEvidence: storage.configured && storage.operational && scanner.configured && scanner.operational });
}));
router.post("/admin/evidence/:evidenceId/rescan", authorizeRoles(...adminRoles), route(async (req, res) => {
  const evidence: any = await InstitutionalEvidence.findById(objectId(req.params.evidenceId)).select("+providerObjectKey +sha256");
  if (!evidence || ["deleted", "retention_pending", "integrity_failed"].includes(evidence.status)) throw AppError.notFound("Institutional evidence is not eligible for rescan");
  await evidenceStorage.verifyPrivateObject({ objectKey: evidence.providerObjectKey, expectedSha256: evidence.sha256, expectedSizeBytes: evidence.sizeBytes, expectedMimeType: evidence.mimeType });
  evidence.status = "scan_pending"; evidence.malwareScanStatus = "pending"; await evidence.save();
  let scan: any;
  try { scan = await malwareScanner.scanPrivateObject({ provider: evidence.provider, objectKey: evidence.providerObjectKey, sha256: evidence.sha256 }); }
  catch (error) { evidence.status = "scan_pending"; evidence.malwareScanStatus = "pending"; evidence.malwareScan = { ...(evidence.malwareScan || {}), provider: malwareScanner.name, status: "unavailable", failureReason: error instanceof Error ? error.message.slice(0, 300) : "Scanner failure", retryCount: (evidence.malwareScan?.retryCount || 0) + 1 }; await evidence.save(); await audit(req, "evidence.rescan_unavailable", "institutional_evidence", String(evidence._id), String(evidence.partnerId), "denied"); throw error; }
  evidence.status = scan.status === "clean" ? "available" : "rejected"; evidence.malwareScanStatus = scan.status; evidence.malwareScan = { provider: malwareScanner.name, version: scan.version, scannedAt: scan.scannedAt, status: scan.status, detection: scan.signature, retryCount: evidence.malwareScan?.retryCount || 0, correlationId: scan.correlationId }; await evidence.save();
  await audit(req, "evidence.rescanned", "institutional_evidence", String(evidence._id), String(evidence.partnerId), scan.status === "clean" ? "allowed" : "denied");
  res.json({ evidenceId: String(evidence._id), status: evidence.status, malwareScanStatus: evidence.malwareScanStatus });
}));

router.post("/partners/:partnerId/verification-evidence", route(async (req, res) => {
  const partner: any = await memberPartner(req, req.params.partnerId);
  if (partner.status === "terminated") throw AppError.forbidden("Terminated institutions cannot resubmit verification");
  if (!isAdmin(req)) await requireInstitutionRoles(partner._id, actor(req), ["owner", "institution_admin"]);
  const input = z.object({ reference: z.string().regex(/^private:\/\/institutional-evidence\/[a-f0-9]{24}$/i).max(300), documentType: z.string().min(2).max(100) }).parse(req.body);
  await requireInstitutionalEvidence(partner._id, input.reference);
  partner.verificationEvidence.push({ ...input, submittedAt: new Date() }); partner.verificationStatus = "submitted";
  if (partner.status === "active") {
    partner.status = "suspended"; partner.suspensionReason = "Verification evidence resubmitted; review required";
    await InstitutionalScopeGrant.updateMany({ partnerId: partner._id, status: "active" }, { $set: { status: "suspended" } });
    await InstitutionalAccessRequest.updateMany({ partnerId: partner._id, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: "Institutional verification resubmitted" } });
  }
  await partner.save();
  await audit(req, "verification.evidence_submitted", "partner", String(partner._id), String(partner._id)); res.status(201).json({ partner });
}));
router.post("/admin/partners/:partnerId/review", authorizeRoles(...adminRoles), route(async (req, res) => {
  const partner: any = await InstitutionalPartner.findById(objectId(req.params.partnerId)); if (!partner) throw AppError.notFound("Institution not found");
  if (partner.status === "terminated") throw AppError.forbidden("Terminated institutions cannot be reverified");
  if (partner.createdBy === actor(req)) throw AppError.forbidden("Maker-checker: institution applicant cannot approve their own verification");
  if (!["submitted", "under_review", "more_information_required"].includes(partner.verificationStatus)) throw AppError.badRequest("Institution must submit or resubmit verification evidence before review");
  const input = z.object({ decision: z.enum(["verified", "rejected", "more_information_required", "under_review"]), reason: z.string().min(5).max(2000), expiresAt: z.string().datetime().optional() }).parse(req.body);
  partner.verificationStatus = input.decision; partner.verificationReviewedBy = actor(req); partner.verificationReviewedAt = new Date(); partner.verificationReviewNote = input.reason;
  if (input.decision === "verified") {
    if (!partner.verificationEvidence?.length) throw AppError.badRequest("At least one private verification evidence reference is required");
    await assertCurrentPartnerEvidence(partner);
    if (input.expiresAt && new Date(input.expiresAt) <= new Date()) throw AppError.badRequest("Institution verification expiry must be in the future");
    partner.status = "pending"; partner.suspensionReason = undefined; partner.verificationExpiresAt = input.expiresAt ? new Date(input.expiresAt) : new Date(Date.now() + 365 * 86400000);
  } else if (["rejected", "more_information_required"].includes(input.decision)) {
    partner.status = "suspended"; partner.suspensionReason = `Verification ${input.decision.replaceAll("_", " ")}`;
    await InstitutionalScopeGrant.updateMany({ partnerId: partner._id, status: "active" }, { $set: { status: "suspended" } });
    await InstitutionalAccessRequest.updateMany({ partnerId: partner._id, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: `Institution verification ${input.decision}` } });
  }
  await partner.save(); await audit(req, `verification.${input.decision}`, "partner", String(partner._id), String(partner._id));
  await enqueueNotification({ eventType: "institutional.verification_decision", source: "institutional", recipients: [...new Set([...(partner.ownerUserIds || []), partner.createdBy])], title: "Institution verification updated", message: `Your institution's verification status is now ${input.decision.replaceAll("_", " ")}.`, severity: input.decision === "rejected" ? "warning" : "info", resourceId: String(partner._id), resourceUrl: "/institutional", idempotencyKey: `institutional-verification:${String(partner._id)}:${input.decision}:${String(partner.verificationReviewedAt?.getTime?.() || Date.now())}` });
  res.json({ partner });
}));
router.post("/admin/legal-authorities/:authorityId/revoke", authorizeRoles(...adminRoles), route(async (req, res) => {
  const authority: any = await InstitutionalLegalAuthority.findById(objectId(req.params.authorityId)); if (!authority) throw AppError.notFound("Legal authority not found");
  if (authority.submittedBy === actor(req)) throw AppError.forbidden("Maker-checker: legal authority submitter cannot revoke their own authority");
  if (authority.verificationStatus !== "verified") throw AppError.badRequest("Only verified legal authorities can be revoked");
  const input = z.object({ reason: z.string().min(5).max(2000) }).parse(req.body);
  authority.verificationStatus = "revoked"; authority.reviewedBy = actor(req); authority.reviewedAt = new Date(); authority.reviewNotes = input.reason; await authority.save();
  await InstitutionalAccessRequest.updateMany({ legalAuthorityId: authority._id, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: "Supporting legal authority revoked" } });
  await audit(req, "legal_authority.revoked", "legal_authority", String(authority._id), String(authority.partnerId));
  await enqueueNotification({ eventType: "institutional.legal_authority_revoked", source: "institutional", recipients: [authority.submittedBy], title: "Legal authority revoked", message: "A legal authority record has been revoked. Requests relying on it can no longer proceed.", severity: "warning", resourceId: String(authority._id), resourceUrl: "/institutional", idempotencyKey: `institutional-legal-authority-revoked:${String(authority._id)}` });
  res.json({ authority });
}));

router.patch("/admin/partners/:partnerId/status", authorizeRoles(...adminRoles), route(async (req, res) => {
  const partner: any = await InstitutionalPartner.findById(objectId(req.params.partnerId)); if (!partner) throw AppError.notFound("Institution not found");
  const input = z.object({ status: z.enum(["active", "suspended", "terminated"]), reason: z.string().min(5).max(2000) }).parse(req.body);
  if (partner.status === "terminated" && input.status !== "terminated") throw AppError.forbidden("Terminated institutions cannot be reactivated");
  if (input.status === "active") {
    if (!hasCurrentInstitutionVerification(partner)) throw AppError.forbidden("Institution must have current verified status before reactivation");
    await assertCurrentPartnerEvidence(partner);
    let activeScopeGrant: any = await InstitutionalScopeGrant.findOne({ partnerId: partner._id, status: "active", validFrom: { $lte: new Date() }, $or: [{ validUntil: null }, { validUntil: { $gt: new Date() } }] }).lean();
    if (!activeScopeGrant) {
      const suspendedGrants: any[] = await InstitutionalScopeGrant.find({ partnerId: partner._id, status: "suspended", validFrom: { $lte: new Date() }, $or: [{ validUntil: null }, { validUntil: { $gt: new Date() } }] }).lean();
      for (const candidate of suspendedGrants) {
        const backing: any = await InstitutionalAgreement.findOne({ _id: candidate.agreementId, partnerId: partner._id, status: "active", effectiveAt: { $lte: new Date() }, expiresAt: { $gt: new Date() } }).lean();
        if (backing) { await assertAgreementEvidence(partner._id, backing); activeScopeGrant = candidate; break; }
      }
      if (activeScopeGrant) await InstitutionalScopeGrant.updateOne({ _id: activeScopeGrant._id, status: "suspended" }, { $set: { status: "active", approvedBy: actor(req), approvedAt: new Date() }, $unset: { revokedBy: 1, revokedAt: 1 } });
    }
    if (!activeScopeGrant) throw AppError.forbidden("Institution requires a current, non-revoked agreement-backed scope before reactivation");
    const activeAgreementDoc: any = await InstitutionalAgreement.findOne({ _id: activeScopeGrant.agreementId, partnerId: partner._id, status: "active", effectiveAt: { $lte: new Date() }, expiresAt: { $gt: new Date() } }).lean();
    if (!activeAgreementDoc) throw AppError.forbidden("The active scope is not backed by an effective agreement");
    await assertAgreementEvidence(partner._id, activeAgreementDoc);
  }
  partner.status = input.status; partner.suspensionReason = input.status === "active" ? undefined : input.reason; await partner.save();
  if (["suspended", "terminated"].includes(input.status)) {
    await InstitutionalScopeGrant.updateMany({ partnerId: partner._id, status: "active" }, { $set: { status: "suspended", revokedBy: actor(req), revokedAt: new Date() } });
    await InstitutionalAccessRequest.updateMany({ partnerId: partner._id, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: `Institution ${input.status}` } });
  }
  await audit(req, `partner.${input.status}`, "partner", String(partner._id), String(partner._id));
  await enqueueNotification({ eventType: "institutional.partner_status", source: "institutional", recipients: [...new Set([...(partner.ownerUserIds || []), partner.createdBy])], title: "Institution status changed", message: `Institution status is now ${input.status}.`, severity: input.status === "active" ? "info" : "warning", resourceId: String(partner._id), resourceUrl: "/institutional", idempotencyKey: `institutional-partner-status:${String(partner._id)}:${input.status}:${Date.now()}` });
  res.json({ partner });
}));

router.post("/partners/:partnerId/agreements", route(async (req, res) => {
  const partner: any = await memberPartner(req, req.params.partnerId);
  if (!isAdmin(req)) await requireInstitutionRoles(partner._id, actor(req), ["owner", "institution_admin"]);
  if (!hasCurrentInstitutionVerification(partner)) throw AppError.forbidden("Current institution verification must be complete before agreement drafting");
  await assertCurrentPartnerEvidence(partner);
  const input = z.object({ title: z.string().min(3).max(180), category: z.enum(["partnership", "telecom_integration", "data_sharing", "safeguarding", "emergency_response", "lawful_request", "technical_integration"]), documentReference: z.string().regex(/^private:\/\/institutional-evidence\/[a-f0-9]{24}$/i).max(300), documentSha256: z.string().regex(/^[a-f0-9]{64}$/i).optional(), jurisdiction: z.string().default("KE"), permittedPurposes: z.array(z.string().min(3).max(300)).max(20).default([]), expiresAt: z.string().datetime().optional() }).parse(req.body);
  await requireInstitutionalEvidence(partner._id, input.documentReference);
  const previous = await InstitutionalAgreement.find({ partnerId: partner._id, title: input.title }).sort({ version: -1 }).limit(1).lean();
  const agreement = await InstitutionalAgreement.create({ ...input, partnerId: partner._id, createdBy: actor(req), version: (previous[0]?.version || 0) + 1, status: "draft", expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined });
  await audit(req, "agreement.created", "agreement", String(agreement._id), String(partner._id));
  await enqueueNotification({ eventType: "institutional.agreement_created", source: "institutional", recipients: [...new Set([...(partner.ownerUserIds || []), partner.createdBy])], title: "Institutional agreement draft created", message: "An institutional agreement draft has been created and is awaiting review. It does not grant access until executed and separately scoped.", severity: "info", resourceId: String(agreement._id), resourceUrl: "/institutional", idempotencyKey: `institutional-agreement-created:${String(agreement._id)}` });
  res.status(201).json({ agreement });
}));
router.post("/admin/agreements/:agreementId/transition", authorizeRoles(...adminRoles), route(async (req, res) => {
  const agreement: any = await InstitutionalAgreement.findById(objectId(req.params.agreementId)); if (!agreement) throw AppError.notFound("Agreement not found");
  if (agreement.createdBy === actor(req) && ["approved_for_signature", "executed", "active"].includes(String(req.body?.status))) throw AppError.forbidden("Maker-checker: agreement drafter cannot approve or activate the agreement");
  const input = z.object({ status: z.enum(["internal_review", "partner_review", "approved_for_signature", "executed", "active", "suspended", "terminated", "rejected"]), reason: z.string().min(3).max(2000).optional(), effectiveAt: z.string().datetime().optional(), expiresAt: z.string().datetime().optional(), institutionalSignatory: z.object({ name: z.string().min(2), title: z.string().min(2), evidenceReference: z.string().regex(/^private:\/\/institutional-evidence\/[a-f0-9]{24}$/i) }).optional(), simtraceSignatory: z.object({ name: z.string().min(2), title: z.string().min(2), evidenceReference: z.string().regex(/^private:\/\/institutional-evidence\/[a-f0-9]{24}$/i) }).optional() }).parse(req.body);
  const allowedTransitions: Record<string, string[]> = { draft: ["internal_review", "rejected"], internal_review: ["partner_review", "rejected"], partner_review: ["internal_review", "approved_for_signature", "rejected"], approved_for_signature: ["executed", "rejected"], executed: ["active"], active: ["suspended", "terminated"], suspended: ["terminated"] };
  if (!(allowedTransitions[agreement.status] || []).includes(input.status)) throw AppError.badRequest(`Invalid agreement transition: ${agreement.status} → ${input.status}`);
  if (["executed", "active"].includes(input.status) && agreement.approvedBy && agreement.approvedBy === actor(req)) throw AppError.forbidden("Maker-checker: agreement reviewer cannot execute or activate the same agreement");
  if (input.status === "executed" && (!input.institutionalSignatory || !input.simtraceSignatory)) throw AppError.badRequest("Executed agreements require signature evidence from both parties");
  if (input.status === "executed") {
    await requireInstitutionalEvidence(agreement.partnerId, agreement.documentReference);
    await requireInstitutionalEvidence(agreement.partnerId, input.institutionalSignatory!.evidenceReference);
    await requireInstitutionalEvidence(agreement.partnerId, input.simtraceSignatory!.evidenceReference);
  }
  if (input.status === "active") {
    if (agreement.status !== "executed") throw AppError.badRequest("Agreement must be executed before activation");
    if (!agreement.institutionalSignatory?.signedAt || !agreement.simtraceSignatory?.signedAt) throw AppError.forbidden("Both parties' signature evidence must be recorded before activation");
    if (!input.effectiveAt && !agreement.effectiveAt) throw AppError.badRequest("Effective date is required");
    if (!input.expiresAt && !agreement.expiresAt) throw AppError.badRequest("Agreement expiry date is required before activation");
    const effectiveAt = input.effectiveAt ? new Date(input.effectiveAt) : agreement.effectiveAt;
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : agreement.expiresAt;
    if (expiresAt && effectiveAt && expiresAt <= effectiveAt) throw AppError.badRequest("Agreement expiry must be after its effective date");
    await assertAgreementEvidence(agreement.partnerId, agreement);
  }
  agreement.status = input.status; agreement.reviewNotes = input.reason || agreement.reviewNotes;
  if (input.effectiveAt) agreement.effectiveAt = new Date(input.effectiveAt); if (input.expiresAt) agreement.expiresAt = new Date(input.expiresAt);
  if (input.institutionalSignatory) agreement.institutionalSignatory = { ...input.institutionalSignatory, signedAt: new Date() };
  if (input.simtraceSignatory) agreement.simtraceSignatory = { ...input.simtraceSignatory, signedAt: new Date() };
  if (input.status === "approved_for_signature") { agreement.approvedBy = actor(req); agreement.approvedAt = new Date(); }
  await agreement.save();
  if (["suspended", "terminated", "rejected"].includes(input.status)) {
    await InstitutionalScopeGrant.updateMany({ agreementId: agreement._id, status: "active" }, { $set: { status: input.status === "suspended" ? "suspended" : "revoked", revokedBy: actor(req), revokedAt: new Date() } });
    await InstitutionalAccessRequest.updateMany({ partnerId: agreement.partnerId, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: `Supporting agreement ${input.status}` } });
  }
  await audit(req, `agreement.${input.status}`, "agreement", String(agreement._id), String(agreement.partnerId));
  const partnerForNotice: any = await InstitutionalPartner.findById(agreement.partnerId).select("ownerUserIds createdBy").lean();
  await enqueueNotification({ eventType: "institutional.agreement_status", source: "institutional", recipients: [...new Set([...(partnerForNotice?.ownerUserIds || []), partnerForNotice?.createdBy].filter((id): id is string => typeof id === "string" && id.length > 0))], title: "Institutional agreement status updated", message: `An institutional agreement moved to ${input.status.replaceAll("_", " ")}.`, severity: ["suspended", "terminated", "rejected"].includes(input.status) ? "warning" : "info", resourceId: String(agreement._id), resourceUrl: "/institutional", idempotencyKey: `institutional-agreement-status:${String(agreement._id)}:${input.status}:${Date.now()}` });
  res.json({ agreement });
}));
router.post("/admin/agreements/:agreementId/scopes", authorizeRoles(...adminRoles), route(async (req, res) => {
  const agreement: any = await InstitutionalAgreement.findById(objectId(req.params.agreementId)); if (!agreement) throw AppError.notFound("Agreement not found");
  if (agreement.status !== "active") throw AppError.forbidden("Only active agreements can receive scope grants");
  const scopePartnerCurrent: any = await InstitutionalPartner.findById(agreement.partnerId).lean();
  if (!hasCurrentInstitutionVerification(scopePartnerCurrent) || scopePartnerCurrent.status === "terminated") throw AppError.forbidden("Institution must be currently verified and not terminated before granting scopes");
  await assertCurrentPartnerEvidence(scopePartnerCurrent); await assertAgreementEvidence(agreement.partnerId, agreement);
  if (!agreement.effectiveAt || agreement.effectiveAt > new Date() || (agreement.expiresAt && agreement.expiresAt <= new Date())) throw AppError.forbidden("Agreement must be within its effective dates before granting scopes");
  if (agreement.createdBy === actor(req)) throw AppError.forbidden("Maker-checker: agreement drafter cannot grant access scopes");
  const input = z.object({ scope: z.string().min(3).max(100), purpose: z.string().min(5).max(300), allowedFields: z.array(z.string().max(80)).max(30).default([]), maxRequestsPerDay: z.number().int().min(1).max(100000).default(100), validUntil: z.string().datetime().optional() }).parse(req.body);
  if (!scopeCatalogue.some(s => s.scope === input.scope)) throw AppError.badRequest("Unknown scope; only catalogued capabilities can be granted");
  if (input.scope !== "account.verify") throw new AppError("This scope is catalogued but not yet executable. It cannot be granted until its real internal or provider capability has been implemented, integrated and certified.", 409, "SCOPE_CAPABILITY_NOT_CERTIFIED");
  const priorGrant: any = await InstitutionalScopeGrant.findOne({ agreementId: agreement._id, scope: input.scope }).lean();
  if (priorGrant?.status === "revoked") throw AppError.forbidden("A revoked scope grant cannot be silently reactivated; create a new agreement version and complete a fresh approval process");
  const fieldAllowlist: Record<string, string[]> = { "account.verify": ["account_exists"], "device.identifier.verify": ["identifier_valid", "verification_source"], "safeguarding.report.submit": [], "safeguarding.case.status": ["case_status"], "notification.send": ["delivery_acknowledgement"] };
  if (input.allowedFields.some(field => !fieldAllowlist[input.scope].includes(field))) throw AppError.badRequest("Requested response fields exceed the approved scope field allowlist");
  const requestedUntil = input.validUntil ? new Date(input.validUntil) : agreement.expiresAt;
  if (requestedUntil && requestedUntil <= new Date()) throw AppError.badRequest("Scope validity must be in the future");
  if (agreement.expiresAt && requestedUntil && requestedUntil > agreement.expiresAt) throw AppError.badRequest("Scope validity cannot exceed the supporting agreement expiry");
  const grant = await InstitutionalScopeGrant.findOneAndUpdate({ agreementId: agreement._id, scope: input.scope }, { $set: { ...input, partnerId: agreement.partnerId, validFrom: new Date(), validUntil: requestedUntil, status: "active", approvedBy: actor(req), approvedAt: new Date(), createdBy: actor(req) } }, { upsert: true, new: true, runValidators: true });
  const partner: any = await InstitutionalPartner.findById(agreement.partnerId); if (partner?.status === "pending") { partner.status = "active"; await partner.save(); }
  await audit(req, "scope.granted", "scope_grant", String(grant._id), String(agreement.partnerId));
  const scopePartner: any = await InstitutionalPartner.findById(agreement.partnerId).select("ownerUserIds createdBy").lean();
  await enqueueNotification({ eventType: "institutional.scope_granted", source: "institutional", recipients: [...new Set([...(scopePartner?.ownerUserIds || []), scopePartner?.createdBy].filter((id): id is string => typeof id === "string" && id.length > 0))], title: "Institutional access scope approved", message: `The ${input.scope} capability has been separately approved for your institution under an active agreement.`, severity: "info", resourceId: String(grant._id), resourceUrl: "/institutional", idempotencyKey: `institutional-scope-granted:${String(grant._id)}:${String(grant.updatedAt || Date.now())}` });
  res.status(201).json({ grant });
}));
router.post("/scopes/:grantId/revoke", authorizeRoles(...adminRoles), route(async (req, res) => {
  const grant: any = await InstitutionalScopeGrant.findById(objectId(req.params.grantId)); if (!grant) throw AppError.notFound("Scope grant not found");
  grant.status = "revoked"; grant.revokedBy = actor(req); grant.revokedAt = new Date(); await grant.save();
  await audit(req, "scope.revoked", "scope_grant", String(grant._id), String(grant.partnerId));
  const scopePartner: any = await InstitutionalPartner.findById(grant.partnerId).select("ownerUserIds createdBy").lean();
  await enqueueNotification({ eventType: "institutional.scope_revoked", source: "institutional", recipients: [...new Set([...(scopePartner?.ownerUserIds || []), scopePartner?.createdBy].filter((id): id is string => typeof id === "string" && id.length > 0))], title: "Institutional access scope revoked", message: `The ${grant.scope} capability has been revoked. New requests under this scope are blocked.`, severity: "warning", resourceId: String(grant._id), resourceUrl: "/institutional", idempotencyKey: `institutional-scope-revoked:${String(grant._id)}` });
  res.json({ grant });
}));
router.post("/partners/:partnerId/authorizations", route(async (req, res) => {
  const partner: any = await InstitutionalPartner.findById(objectId(req.params.partnerId));
  if (!hasActiveInstitution(partner)) throw AppError.forbidden("Institution must be currently verified and active before consent can be granted");
  const input = z.object({ subjectUserId: z.string().min(3), scopes: z.array(z.string()).min(1).max(10), purpose: z.string().min(5).max(300), basis: z.enum(["subject_consent", "verified_guardian_authorization", "legal_process", "emergency_review"]), evidenceReference: z.string().max(300).optional(), legalAuthorityId: z.string().optional(), expiresAt: z.string().datetime().optional() }).parse(req.body);
  const subjectUserId = input.subjectUserId === "self" ? actor(req) : input.subjectUserId;
  if (input.basis === "subject_consent" && subjectUserId !== actor(req)) throw AppError.forbidden("A user may grant direct institutional consent only for their own account");
  if (input.basis !== "subject_consent" && !isAdmin(req)) throw AppError.forbidden("Non-user consent bases require authorized review");
  if (input.basis === "verified_guardian_authorization" && (!input.evidenceReference || !input.legalAuthorityId)) throw AppError.badRequest("Verified guardian authority evidence and authority record are required");
  let verifiedAuthority: any;
  if (["legal_process", "emergency_review", "verified_guardian_authorization"].includes(input.basis)) {
    if (!input.legalAuthorityId) throw AppError.badRequest("Verified legal authority reference is required");
    verifiedAuthority = await InstitutionalLegalAuthority.findOne({ _id: objectId(input.legalAuthorityId), partnerId: partner._id, verificationStatus: "verified", $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).lean();
    if (!verifiedAuthority || verifiedAuthority.targetUserId !== subjectUserId || input.scopes.some(scope => !verifiedAuthority.authorizedScopes?.includes(scope))) throw AppError.forbidden("Legal authority must be independently verified for this subject and every requested scope");
    await requireInstitutionalEvidence(partner._id, verifiedAuthority.evidenceReference);
    if (input.basis === "verified_guardian_authorization") {
      if (verifiedAuthority.authorityType !== "guardian_authority") throw AppError.forbidden("Authority record is not a verified guardian authorization");
      if (input.evidenceReference !== verifiedAuthority.evidenceReference) throw AppError.forbidden("Guardian authorization evidence must match the independently verified authority record");
      await requireInstitutionalEvidence(partner._id, input.evidenceReference ?? "");
    }
    if (input.basis === "emergency_review" && verifiedAuthority.authorityType !== "emergency_basis") throw AppError.forbidden("Authority record is not a verified emergency authority");
  }
  for (const scope of input.scopes) await activeGrant(partner._id, scope);
  const consentExpiry = input.expiresAt ? new Date(input.expiresAt) : new Date(Date.now() + 90 * 86400000);
  if (consentExpiry <= new Date() || consentExpiry > new Date(Date.now() + 365 * 86400000)) throw AppError.badRequest("Subject authorization must expire within the next 365 days");
  if (verifiedAuthority?.expiresAt && consentExpiry > verifiedAuthority.expiresAt) throw AppError.badRequest("Authorization cannot outlive its supporting legal authority");
  const authorization = await InstitutionalAuthorization.create({ ...input, subjectUserId, partnerId: partner._id, createdBy: actor(req), legalAuthorityId: input.legalAuthorityId ? objectId(input.legalAuthorityId) : undefined, confidential: Boolean(verifiedAuthority?.confidentialityRequired), expiresAt: consentExpiry });
  await audit(req, "authorization.granted", "authorization", String(authorization._id), String(partner._id)); res.status(201).json({ authorization });
}));
router.get("/authorizations/mine", route(async (req, res) => {
  const authorizations = await InstitutionalAuthorization.find({ subjectUserId: actor(req), confidential: { $ne: true } }).populate("partnerId", "legalName category").sort({ createdAt: -1 }).lean();
  res.json({ authorizations });
}));
router.get("/disclosures/mine", route(async (req, res) => {
  const disclosures = await InstitutionalAccessRequest.find({ targetUserId: actor(req), status: "completed", confidential: { $ne: true } }).select("requestRef partnerId scope purpose disclosedFields executedAt createdAt").populate("partnerId", "legalName category").sort({ executedAt: -1 }).limit(100).lean();
  res.json({ disclosures });
}));

router.post("/authorizations/:authorizationId/revoke", route(async (req, res) => {
  const authorization: any = await InstitutionalAuthorization.findById(objectId(req.params.authorizationId)); if (!authorization) throw AppError.notFound("Authorization not found");
  if (authorization.subjectUserId !== actor(req) && !isAdmin(req)) throw AppError.forbidden("Only the data subject or authorized SIMTRACE administrator may revoke this authorization");
  authorization.status = "revoked"; authorization.revokedAt = new Date(); authorization.revokedBy = actor(req); await authorization.save();
  await InstitutionalAccessRequest.updateMany({ authorizationId: authorization._id, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: "Underlying authorization was revoked" } });
  await audit(req, "authorization.revoked", "authorization", String(authorization._id), String(authorization.partnerId)); res.json({ authorization });
}));
router.post("/partners/:partnerId/legal-authorities", route(async (req, res) => {
  const partner: any = await memberPartner(req, req.params.partnerId, true);
  if (!isAdmin(req)) await requireInstitutionRoles(partner._id, actor(req), ["owner", "institution_admin", "compliance_officer"], "legal_authority.submit");
  const input = z.object({ targetUserId: z.string().min(3), authorityType: z.enum(["court_order", "statutory_request", "guardian_authority", "emergency_basis", "other"]), issuingAuthority: z.string().min(2).max(180), referenceNumber: z.string().min(2).max(120), jurisdiction: z.string().min(2).default("KE"), issuedAt: z.string().datetime().optional(), expiresAt: z.string().datetime().optional(), scopeDescription: z.string().min(10).max(1500), authorizedScopes: z.array(z.enum(scopeKeys)).min(1).max(10), evidenceReference: z.string().regex(/^private:\/\/institutional-evidence\/[a-f0-9]{24}$/i).max(300) }).parse(req.body);
  await requireInstitutionalEvidence(partner._id, input.evidenceReference);
  if (!await User.exists({ _id: objectId(input.targetUserId) })) throw AppError.notFound("Target SIMTRACE account not found");
  if (input.issuedAt && new Date(input.issuedAt) > new Date()) throw AppError.badRequest("Legal authority issue date cannot be in the future");
  if (input.expiresAt && new Date(input.expiresAt) <= new Date()) throw AppError.badRequest("Expired legal authority cannot be submitted for review");
  if (input.issuedAt && input.expiresAt && new Date(input.expiresAt) <= new Date(input.issuedAt)) throw AppError.badRequest("Legal authority expiry must be after its issue date");
  const authority = await InstitutionalLegalAuthority.create({ ...input, partnerId: partner._id, submittedBy: actor(req), issuedAt: input.issuedAt ? new Date(input.issuedAt) : undefined, expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined });
  await audit(req, "legal_authority.submitted", "legal_authority", String(authority._id), String(partner._id)); res.status(201).json({ authority });
}));
router.post("/admin/legal-authorities/:authorityId/review", authorizeRoles(...adminRoles), route(async (req, res) => {
  const authority: any = await InstitutionalLegalAuthority.findById(objectId(req.params.authorityId)); if (!authority) throw AppError.notFound("Legal authority not found");
  if (authority.submittedBy === actor(req)) throw AppError.forbidden("Maker-checker: legal authority submitter cannot verify their own evidence");
  if (!["submitted", "under_review"].includes(authority.verificationStatus)) throw AppError.badRequest("Only submitted or under-review legal authorities can be reviewed");
  if (req.body?.decision === "verified" && authority.expiresAt && authority.expiresAt <= new Date()) throw AppError.forbidden("Expired legal authority cannot be verified");
  if (req.body?.decision === "verified") await requireInstitutionalEvidence(authority.partnerId, authority.evidenceReference);
  const input = z.object({ decision: z.enum(["verified", "rejected", "under_review"]), notes: z.string().min(5).max(2000), confidentialityRequired: z.boolean().optional() }).parse(req.body);
  if (input.confidentialityRequired !== undefined && input.decision !== "verified") throw AppError.badRequest("Confidentiality restrictions can only be recorded on a verified authority");
  if (input.confidentialityRequired !== undefined) authority.confidentialityRequired = input.confidentialityRequired;
  authority.verificationStatus = input.decision; authority.reviewedBy = actor(req); authority.reviewedAt = new Date(); authority.reviewNotes = input.notes; await authority.save();
  if (input.decision === "rejected") await InstitutionalAccessRequest.updateMany({ legalAuthorityId: authority._id, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: "Supporting legal authority was rejected" } });
  await audit(req, `legal_authority.${input.decision}`, "legal_authority", String(authority._id), String(authority.partnerId));
  const legalPartner: any = await InstitutionalPartner.findById(authority.partnerId).select("ownerUserIds createdBy").lean();
  await enqueueNotification({ eventType: "institutional.legal_authority_review", source: "institutional", recipients: [...new Set([authority.submittedBy, ...(legalPartner?.ownerUserIds || []), legalPartner?.createdBy].filter((id): id is string => typeof id === "string" && id.length > 0))], title: "Legal authority review updated", message: `A submitted legal authority record is now ${input.decision.replaceAll("_", " ")}.`, severity: input.decision === "rejected" ? "warning" : "info", resourceId: String(authority._id), resourceUrl: "/institutional", idempotencyKey: `institutional-legal-review:${String(authority._id)}:${input.decision}` });
  res.json({ authority });
}));
async function assertRequestOfficer(partner: any, req: AuthenticatedRequest) {
  const currentMember: any = await InstitutionalMember.findOne({ partnerId: partner._id, userId: actor(req), status: "active" }).lean();
  if (!isAdmin(req) && currentMember && !["owner", "institution_admin"].includes(currentMember.role) && !(currentMember.role === "request_officer" && currentMember.permissions?.includes("request.submit"))) throw AppError.forbidden("Institution request-officer role and request.submit permission are required");
}
const accessRequestInput = z.object({ targetUserId: z.string().min(3), scope: z.enum(scopeKeys), purpose: z.string().min(5).max(500), jurisdiction: z.string().default("KE"), authorizationId: z.string().optional(), legalAuthorityId: z.string().optional(), urgency: z.enum(["routine", "urgent", "emergency"]).default("routine"), evidenceReferences: z.array(z.string().regex(/^private:\/\/institutional-evidence\/[a-f0-9]{24}$/i).max(300)).max(10).default([]) });
router.post("/partners/:partnerId/requests/drafts", route(async (req, res) => {
  const partner: any = await memberPartner(req, req.params.partnerId, true); await assertRequestOfficer(partner, req);
  const input = accessRequestInput.parse(req.body); const targetId = objectId(input.targetUserId);
  for (const reference of input.evidenceReferences) await requireInstitutionalEvidence(partner._id, reference);
  if (!await User.exists({ _id: targetId })) throw AppError.notFound("Target SIMTRACE account not found");
  const draft = await InstitutionalAccessRequest.create({ ...input, requestRef: `SIM-${new Date().toISOString().slice(0,10).replace(/-/g,"")}-${randomUUID().slice(0,8).toUpperCase()}`, partnerId: partner._id, requestedBy: actor(req), authorizationId: input.authorizationId ? objectId(input.authorizationId) : undefined, legalAuthorityId: input.legalAuthorityId ? objectId(input.legalAuthorityId) : undefined, status: "draft" });
  await audit(req, "access_request.draft_saved", "access_request", String(draft._id), String(partner._id)); res.status(201).json({ request: draft });
}));
router.post("/partners/:partnerId/requests", route(async (req, res) => {
  const partner: any = await memberPartner(req, req.params.partnerId, true); await assertRequestOfficer(partner, req);
  const input = accessRequestInput.parse(req.body); const authorization = await validateAccessRequest(partner, input);
  const request = await InstitutionalAccessRequest.create({ ...input, confidential: authorization.confidential, requestRef: `SIM-${new Date().toISOString().slice(0,10).replace(/-/g,"")}-${randomUUID().slice(0,8).toUpperCase()}`, partnerId: partner._id, requestedBy: actor(req), authorizationId: authorization.authorizationId, legalAuthorityId: authorization.legalAuthorityId, status: authorization.legalAuthorityId ? "legal_review" : "authorization_review" });
  await audit(req, "access_request.submitted", "access_request", String(request._id), String(partner._id)); res.status(201).json({ request });
}));
router.post("/requests/:requestId/submit", route(async (req, res) => {
  const request: any = await InstitutionalAccessRequest.findById(objectId(req.params.requestId)); if (!request) throw AppError.notFound("Request not found");
  if (request.requestedBy !== actor(req)) throw AppError.forbidden("Only the institutional request creator may submit this draft");
  if (request.status !== "draft") throw AppError.badRequest("Only draft requests can be submitted; use the supplement action for information requests");
  if (request.expiresAt && request.expiresAt <= new Date()) throw AppError.badRequest("This request draft has expired");
  const partner: any = await InstitutionalPartner.findById(request.partnerId); if (!partner || partner.status !== "active" || partner.verificationStatus !== "verified") throw AppError.forbidden("Institution is no longer active and verified");
  const validation = await validateAccessRequest(partner, request);
  request.authorizationId = validation.authorizationId; request.legalAuthorityId = validation.legalAuthorityId; request.confidential = validation.confidential;
  request.status = validation.legalAuthorityId ? "legal_review" : "authorization_review"; request.decisionReason = undefined; request.reviewedBy = undefined; request.reviewedAt = undefined;
  await request.save(); await audit(req, "access_request.submitted", "access_request", String(request._id), String(partner._id)); res.json({ request });
}));
router.post("/requests/:requestId/cancel", route(async (req, res) => {
  const request: any = await InstitutionalAccessRequest.findById(objectId(req.params.requestId)); if (!request) throw AppError.notFound("Request not found");
  if (request.requestedBy !== actor(req) && !isAdmin(req)) throw AppError.forbidden("Only the request creator or SIMTRACE administrator may cancel this request");
  if (!["draft", "submitted", "authorization_review", "legal_review", "more_information_required", "approved"].includes(request.status)) throw AppError.badRequest("This request can no longer be cancelled");
  request.status = "cancelled"; request.decisionReason = "Cancelled by authorized requester"; await request.save(); await audit(req, "access_request.cancelled", "access_request", String(request._id), String(request.partnerId)); res.json({ request });
}));
router.post("/requests/:requestId/supplement", route(async (req, res) => {
  const request: any = await InstitutionalAccessRequest.findById(objectId(req.params.requestId)); if (!request) throw AppError.notFound("Request not found");
  if (request.requestedBy !== actor(req)) throw AppError.forbidden("Only the original institutional requester may provide additional evidence");
  if (request.status !== "more_information_required") throw AppError.badRequest("This request is not awaiting additional information");
  if (request.expiresAt && request.expiresAt <= new Date()) throw AppError.badRequest("This request has expired");
  const input = z.object({ evidenceReferences: z.array(z.string().regex(/^private:\/\/institutional-evidence\/[a-f0-9]{24}$/i).max(300)).min(1).max(10) }).parse(req.body);
  const partner: any = await InstitutionalPartner.findById(request.partnerId); if (!hasActiveInstitution(partner)) throw AppError.forbidden("Institution is no longer currently active and verified");
  const combinedEvidenceReferences = [...new Set([...(request.evidenceReferences || []), ...input.evidenceReferences])];
  const validation = await validateAccessRequest(partner, { ...request.toObject(), evidenceReferences: combinedEvidenceReferences });
  request.evidenceReferences = combinedEvidenceReferences;
  request.authorizationId = validation.authorizationId; request.legalAuthorityId = validation.legalAuthorityId; request.confidential = validation.confidential; request.status = validation.legalAuthorityId ? "legal_review" : "authorization_review"; request.decisionReason = undefined; request.reviewedBy = undefined; request.reviewedAt = undefined; await request.save();
  await audit(req, "access_request.supplemented", "access_request", String(request._id), String(request.partnerId)); res.json({ request });
}));
router.get("/requests", route(async (req, res) => {
  const uid = actor(req); const partnerIds = isAdmin(req) ? undefined : await requestVisiblePartnerIds(uid);
  const filter = isAdmin(req) ? {} : { partnerId: { $in: partnerIds } };
  const requests = await InstitutionalAccessRequest.find(filter).sort({ createdAt: -1 }).limit(100).lean(); res.json({ requests });
}));
router.post("/admin/requests/:requestId/review", authorizeRoles(...adminRoles), route(async (req, res) => {
  const request: any = await InstitutionalAccessRequest.findById(objectId(req.params.requestId)); if (!request) throw AppError.notFound("Request not found");
  if (request.requestedBy === actor(req)) throw AppError.forbidden("Maker-checker: request submitter cannot approve their own request");
  if (!["submitted", "authorization_review", "legal_review"].includes(request.status)) throw AppError.badRequest("Request is not in a reviewable state");
  if (request.expiresAt && request.expiresAt <= new Date()) throw AppError.forbidden("Expired access requests cannot be approved");
  const input = z.object({ decision: z.enum(["approved", "rejected", "more_information_required"]), reason: z.string().min(5).max(2000) }).parse(req.body);
  if (input.decision === "approved") {
    const partner: any = await InstitutionalPartner.findById(request.partnerId).lean();
    if (!hasActiveInstitution(partner)) throw AppError.forbidden("Institution is no longer currently verified and authorized");
    await activeGrant(request.partnerId, request.scope);
    if (request.authorizationId) {
      const auth: any = await InstitutionalAuthorization.findOne({ _id: request.authorizationId, partnerId: request.partnerId, status: "active", subjectUserId: request.targetUserId, scopes: request.scope, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).lean();
      if (!auth) throw AppError.forbidden("Subject authorization is no longer active");
    }
    if (request.legalAuthorityId) {
      const legal: any = await InstitutionalLegalAuthority.findOne({ _id: request.legalAuthorityId, partnerId: request.partnerId, targetUserId: request.targetUserId, verificationStatus: "verified", authorizedScopes: request.scope, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).lean();
      if (!legal || legal.targetUserId !== request.targetUserId || !legal.authorizedScopes?.includes(request.scope)) throw AppError.forbidden("Legal authority is no longer valid or does not cover this target and scope");
      await requireInstitutionalEvidence(request.partnerId, legal.evidenceReference);
    }
  }
  request.status = input.decision; request.decisionReason = input.reason; request.reviewedBy = actor(req); request.reviewedAt = new Date(); await request.save();
  await audit(req, `access_request.${input.decision}`, "access_request", String(request._id), String(request.partnerId));
  const partner: any = await InstitutionalPartner.findById(request.partnerId).select("ownerUserIds createdBy").lean();
  await enqueueNotification({ eventType: "institutional.request_decision", source: "institutional", recipients: [...new Set([request.requestedBy, ...(partner?.ownerUserIds || []), partner?.createdBy].filter(Boolean))], title: "Institutional request reviewed", message: `Request ${request.requestRef} has been ${input.decision.replaceAll("_", " ")}.`, severity: input.decision === "rejected" ? "warning" : "info", resourceId: String(request._id), resourceUrl: "/institutional", idempotencyKey: `institutional-request-review:${String(request._id)}:${input.decision}` });
  res.json({ request });
}));
router.post("/admin/requests/:requestId/post-event-review", authorizeRoles(...adminRoles), route(async (req, res) => {
  const request: any = await InstitutionalAccessRequest.findById(objectId(req.params.requestId)); if (!request) throw AppError.notFound("Request not found");
  if (request.urgency !== "emergency" || request.status !== "completed" || request.postEventReviewStatus !== "pending") throw AppError.badRequest("Only completed emergency requests awaiting post-event review can be reviewed");
  if (request.executedBy === actor(req) || request.reviewedBy === actor(req)) throw AppError.forbidden("Post-event review must be independent of request approval and execution");
  const input = z.object({ decision: z.enum(["reviewed", "escalated", "non_compliant"]), notes: z.string().min(10).max(3000) }).parse(req.body);
  request.postEventReviewStatus = input.decision; request.postEventReviewedBy = actor(req); request.postEventReviewedAt = new Date(); request.postEventReviewNotes = input.notes; await request.save();
  await audit(req, `emergency.post_event_${input.decision}`, "access_request", String(request._id), String(request.partnerId)); res.json({ request });
}));

router.post("/admin/requests/:requestId/execute", authorizeRoles(...adminRoles), route(async (req, res) => {
  const request: any = await InstitutionalAccessRequest.findById(objectId(req.params.requestId)); if (!request) throw AppError.notFound("Request not found");
  if (request.status !== "approved") throw AppError.forbidden("Only approved requests can be executed");
  if (request.expiresAt && request.expiresAt <= new Date()) throw AppError.forbidden("Access request expired before execution");
  const partner: any = await InstitutionalPartner.findById(request.partnerId).lean(); if (!hasActiveInstitution(partner)) throw AppError.forbidden("Institution is no longer currently active and verified");
  const { grant, agreement } = await activeGrant(request.partnerId, request.scope);
  if (!(agreement.permittedPurposes || []).some((allowed: string) => allowed.trim().toLowerCase() === request.purpose.trim().toLowerCase())) throw AppError.forbidden("The request purpose is no longer covered by the executed agreement");
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const todayCount = await InstitutionalAccessRequest.countDocuments({ partnerId: request.partnerId, scope: request.scope, status: "completed", executedAt: { $gte: dayStart } });
  if (todayCount >= grant.maxRequestsPerDay) throw AppError.forbidden("Daily scope grant request limit has been reached");
  if (request.authorizationId) {
    const auth: any = await InstitutionalAuthorization.findOne({ _id: request.authorizationId, partnerId: request.partnerId, status: "active", subjectUserId: request.targetUserId, scopes: request.scope, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).lean();
    if (!auth) throw AppError.forbidden("Authorization was revoked or expired before execution");
    if (auth.legalAuthorityId && String(auth.legalAuthorityId) !== String(request.legalAuthorityId || "")) throw AppError.forbidden("Supporting legal authority must be revalidated before execution");
  }
  if (request.legalAuthorityId) {
    const legal: any = await InstitutionalLegalAuthority.findOne({ _id: request.legalAuthorityId, partnerId: request.partnerId, targetUserId: request.targetUserId, verificationStatus: "verified", authorizedScopes: request.scope, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).lean();
    if (!legal) throw AppError.forbidden("Legal authority was revoked, expired or no longer covers this target and scope");
    await requireInstitutionalEvidence(request.partnerId, legal.evidenceReference);
  }
  // No telecom subscriber/location API is called here. This release only executes the low-risk account existence proof.
  if (request.scope !== "account.verify") throw AppError.badRequest("This capability requires an approved provider adapter or a separately certified internal handler; no live provider data was queried");
  if (!grant.allowedFields?.includes("account_exists")) throw AppError.forbidden("The active scope grant does not permit disclosure of account_exists");
  const { User } = await import("../../db/index.js");
  const exists = await User.exists({ _id: objectId(request.targetUserId) });
  request.status = "completed"; request.executedAt = new Date(); request.executedBy = actor(req); request.postEventReviewStatus = request.urgency === "emergency" ? "pending" : "not_required"; request.disclosedFields = ["account_exists"];
  request.resultSummary = { accountExists: Boolean(exists), resultType: "minimal_verification", disclosedFields: ["account_exists"], notice: "No profile, contact, family, location or device data was disclosed." };
  await request.save(); await audit(req, "disclosure.executed", "access_request", String(request._id), String(request.partnerId), "allowed", undefined, { scope: request.scope, disclosedFields: request.disclosedFields, grantId: String(grant._id) });
  if (!request.confidential) {
    const disclosurePartner: any = await InstitutionalPartner.findById(request.partnerId).select("legalName").lean();
    await enqueueNotification({ eventType: "institutional.disclosure_completed", source: "institutional", recipients: [request.targetUserId], title: "Institutional information check completed", message: `${disclosurePartner?.legalName || "An approved institution"} completed an authorized account-existence check. Only a yes/no account match was disclosed.`, severity: "info", resourceId: String(request._id), resourceUrl: "/institutional", idempotencyKey: `institutional-disclosure:${String(request._id)}` });
  }
  res.json({ requestRef: request.requestRef, result: request.resultSummary });
}));
router.post("/privacy/requests", route(async (req, res) => {
  const uid = actor(req);
  const input = z.object({ caseType: z.enum(["data_access", "data_correction", "data_deletion", "data_portability", "processing_objection", "restriction", "privacy_complaint"]), partnerId: z.string().optional(), description: z.string().min(20).max(5000), requestedAction: z.string().max(2000).optional(), dataCategories: z.array(z.string().max(100)).max(20).default([]) }).parse(req.body);
  if (input.partnerId && !await InstitutionalPartner.exists({ _id: objectId(input.partnerId) })) throw AppError.notFound("Institution not found");
  const caseRecord = await InstitutionalComplianceCase.create({ caseRef: `SIM-PRIV-${new Date().toISOString().slice(0,10).replace(/-/g,"")}-${randomUUID().slice(0,8).toUpperCase()}`, caseType: input.caseType, reportedBy: uid, subjectUserId: uid, partnerId: input.partnerId ? objectId(input.partnerId) : undefined, description: input.description, requestedAction: input.requestedAction, dataCategories: input.dataCategories, evidenceReferences: [], status: "submitted", dueAt: new Date(Date.now() + 30 * 86400000) });
  await audit(req, "privacy_request.submitted", "compliance_case", String(caseRecord._id), input.partnerId);
  await enqueueNotification({ eventType: "institutional.privacy_request_submitted", source: "institutional", recipients: [uid], title: "Privacy request submitted", message: `Your privacy request ${caseRecord.caseRef} has been received for review.`, severity: "info", resourceId: String(caseRecord._id), resourceUrl: "/institutional", idempotencyKey: `privacy-request-submitted:${String(caseRecord._id)}` });
  res.status(201).json({ case: caseRecord });
}));
router.post("/privacy/requests/:caseId/supplement", route(async (req, res) => {
  const item: any = await InstitutionalComplianceCase.findOne({ _id: objectId(req.params.caseId), subjectUserId: actor(req), caseType: { $in: ["data_access", "data_correction", "data_deletion", "data_portability", "processing_objection", "restriction", "privacy_complaint"] } });
  if (!item) throw AppError.notFound("Privacy request not found");
  if (item.status !== "more_information_required") throw AppError.badRequest("This privacy request is not awaiting additional information");
  const input = z.object({ response: z.string().min(5).max(2000) }).parse(req.body);
  item.requestedAction = `${item.requestedAction || ""}\nAdditional information: ${input.response}`.slice(0, 2000);
  item.status = "submitted"; item.reviewNotes = undefined; await item.save();
  await audit(req, "privacy_request.supplemented", "compliance_case", String(item._id), item.partnerId ? String(item.partnerId) : undefined);
  res.json({ case: item });
}));
router.post("/privacy/requests/:caseId/cancel", route(async (req, res) => {
  const item: any = await InstitutionalComplianceCase.findOne({ _id: objectId(req.params.caseId), subjectUserId: actor(req), caseType: { $in: ["data_access", "data_correction", "data_deletion", "data_portability", "processing_objection", "restriction", "privacy_complaint"] } });
  if (!item) throw AppError.notFound("Privacy request not found");
  if (!["submitted", "triage", "under_review", "more_information_required", "overdue"].includes(item.status)) throw AppError.badRequest("This privacy request can no longer be cancelled");
  item.status = "cancelled"; item.closedAt = new Date(); await item.save(); await audit(req, "privacy_request.cancelled", "compliance_case", String(item._id), item.partnerId ? String(item.partnerId) : undefined); res.json({ case: item });
}));
router.get("/privacy/requests/mine", route(async (req, res) => {
  const cases = await InstitutionalComplianceCase.find({ subjectUserId: actor(req), caseType: { $in: ["data_access", "data_correction", "data_deletion", "data_portability", "processing_objection", "restriction", "privacy_complaint"] } }).select("caseRef caseType partnerId status description requestedAction dataCategories dueAt reviewNotes resolution resolutionNotes createdAt updatedAt").populate("partnerId", "legalName").sort({ createdAt: -1 }).lean();
  res.json({ cases });
}));
router.get("/admin/compliance/cases", authorizeRoles(...adminRoles), route(async (req, res) => {
  const filter: any = {};
  if (req.query.caseType) filter.caseType = String(req.query.caseType);
  if (req.query.status) filter.status = String(req.query.status);
  const cases = await InstitutionalComplianceCase.find(filter).sort({ createdAt: -1 }).limit(200).lean(); res.json({ cases });
}));
router.post("/admin/compliance/cases/:caseId/review", authorizeRoles(...adminRoles), route(async (req, res) => {
  const item: any = await InstitutionalComplianceCase.findById(objectId(req.params.caseId)); if (!item || !["data_access", "data_correction", "data_deletion", "data_portability", "processing_objection", "restriction", "privacy_complaint"].includes(item.caseType)) throw AppError.notFound("Privacy case not found");
  if (item.reportedBy === actor(req)) throw AppError.forbidden("Maker-checker: case reporter cannot review their own case");
  if (!["submitted", "triage", "under_review", "more_information_required", "escalated", "overdue"].includes(item.status)) throw AppError.badRequest("Compliance case is not in a reviewable state");
  const input = z.object({ status: z.enum(["triage", "under_review", "more_information_required", "approved", "rejected", "escalated"]), notes: z.string().min(5).max(3000), assignedTo: z.string().optional() }).parse(req.body);
  const caseTransitions: Record<string, string[]> = { submitted: ["triage", "under_review", "more_information_required", "approved", "rejected", "escalated"], triage: ["under_review", "more_information_required", "approved", "rejected", "escalated"], under_review: ["more_information_required", "approved", "rejected", "escalated"], overdue: ["triage", "under_review", "more_information_required", "approved", "rejected", "escalated"], escalated: ["under_review", "approved", "rejected"] };
  if (!(caseTransitions[item.status] || []).includes(input.status)) throw AppError.badRequest(`Invalid privacy case transition: ${item.status} → ${input.status}`);
  item.status = input.status; item.reviewedBy = actor(req); item.reviewedAt = new Date(); item.reviewNotes = input.notes; if (input.assignedTo) item.assignedTo = input.assignedTo; await item.save();
  await audit(req, `compliance_case.${input.status}`, "compliance_case", String(item._id), item.partnerId ? String(item.partnerId) : undefined);
  if (item.subjectUserId) await enqueueNotification({ eventType: "institutional.privacy_request_status", source: "institutional", recipients: [item.subjectUserId], title: "Privacy request status updated", message: `Your privacy request ${item.caseRef} has moved to ${input.status.replaceAll("_", " ")}.`, severity: input.status === "rejected" ? "warning" : "info", resourceId: String(item._id), resourceUrl: "/institutional", idempotencyKey: `privacy-request-status:${String(item._id)}:${input.status}:${Date.now()}` });
  res.json({ case: item });
}));
router.post("/admin/compliance/cases/:caseId/resolve", authorizeRoles(...adminRoles), route(async (req, res) => {
  const item: any = await InstitutionalComplianceCase.findById(objectId(req.params.caseId)); if (!item || !["data_access", "data_correction", "data_deletion", "data_portability", "processing_objection", "restriction", "privacy_complaint"].includes(item.caseType)) throw AppError.notFound("Privacy case not found");
  if (item.reportedBy === actor(req) || item.reviewedBy === actor(req)) throw AppError.forbidden("Maker-checker: case reporter or initial reviewer cannot resolve the case");
  if (!["approved", "rejected", "in_progress", "contained", "escalated", "overdue"].includes(item.status)) throw AppError.badRequest("Compliance case must be reviewed before resolution");
  const input = z.object({ resolution: z.enum(["fulfilled", "partially_fulfilled", "declined", "contained", "no_breach_confirmed", "other"]), notes: z.string().min(10).max(4000), resolutionReference: z.string().regex(/^private:\/\/institutional-evidence\/[a-f0-9]{24}$/i).optional() }).parse(req.body);
  if (["fulfilled", "partially_fulfilled"].includes(input.resolution) && !input.resolutionReference) throw AppError.badRequest("Private resolution evidence reference is required");
  if (input.resolutionReference && item.partnerId) await requireInstitutionalEvidence(item.partnerId, input.resolutionReference);
  item.resolution = input.resolution; item.resolutionNotes = input.notes; item.resolutionReference = input.resolutionReference; item.status = "resolved"; item.closedAt = new Date(); await item.save();
  await audit(req, "compliance_case.resolved", "compliance_case", String(item._id), item.partnerId ? String(item.partnerId) : undefined);
  if (item.subjectUserId) await enqueueNotification({ eventType: "institutional.privacy_request_resolved", source: "institutional", recipients: [item.subjectUserId], title: "Privacy request resolution recorded", message: `A resolution has been recorded for your privacy request ${item.caseRef}. Sign in to review the status and response.`, severity: "info", resourceId: String(item._id), resourceUrl: "/institutional", idempotencyKey: `privacy-request-resolved:${String(item._id)}` });
  res.json({ case: item });
}));
router.post("/admin/security/incidents", authorizeRoles(...adminRoles), route(async (req, res) => {
  const input = z.object({ caseType: z.enum(["personal_data_breach", "security_incident"]), description: z.string().min(20).max(5000), severity: z.enum(["low", "medium", "high", "critical"]), dataCategories: z.array(z.string().max(100)).max(30).default([]), incidentAt: z.string().datetime().optional(), discoveredAt: z.string().datetime(), breachRole: z.enum(["data_controller", "data_processor", "unknown"]).optional(), affectedUsersEstimate: z.number().int().min(0).optional(), containmentActions: z.array(z.string().min(5).max(1000)).default([]), partnerId: z.string().optional() }).parse(req.body);
  if (new Date(input.discoveredAt) > new Date()) throw AppError.badRequest("Incident discovery time cannot be in the future");
  if (input.incidentAt && new Date(input.incidentAt) > new Date(input.discoveredAt)) throw AppError.badRequest("Incident occurrence cannot be later than discovery");
  if (input.caseType === "personal_data_breach" && !input.breachRole) throw AppError.badRequest("Record whether SIMTRACE is acting as data controller, data processor or whether the role is still unknown");
  if (input.partnerId && !await InstitutionalPartner.exists({ _id: objectId(input.partnerId) })) throw AppError.notFound("Institution not found");
  const incident = await InstitutionalComplianceCase.create({ caseRef: `SIM-INC-${new Date().toISOString().slice(0,10).replace(/-/g,"")}-${randomUUID().slice(0,8).toUpperCase()}`, caseType: input.caseType, reportedBy: actor(req), description: input.description, severity: input.severity, dataCategories: input.dataCategories, incidentAt: input.incidentAt ? new Date(input.incidentAt) : undefined, discoveredAt: new Date(input.discoveredAt), breachRole: input.breachRole, regulatoryDueAt: input.caseType === "personal_data_breach" && input.breachRole !== "unknown" ? new Date(new Date(input.discoveredAt).getTime() + (input.breachRole === "data_processor" ? 48 : 72) * 3600000) : undefined, affectedUsersEstimate: input.affectedUsersEstimate, containmentActions: input.containmentActions, partnerId: input.partnerId ? objectId(input.partnerId) : undefined, status: "triage", dueAt: new Date(Date.now() + Number(process.env.SIMTRACE_INCIDENT_REVIEW_SLA_HOURS || 24) * 3600000) });
  await audit(req, "security_incident.created", "compliance_case", String(incident._id), input.partnerId);
  const administrators: any[] = await User.find({ role: "super_admin" }).select("_id").lean();
  await enqueueNotification({ eventType: "institutional.security_incident", source: "institutional", recipients: administrators.map(u => String(u._id)), title: "Security incident requires review", message: `A ${input.severity} security incident has been recorded and requires independent assessment.`, severity: input.severity === "critical" ? "critical" : "warning", resourceId: String(incident._id), resourceUrl: "/admin/institutions", idempotencyKey: `security-incident-created:${String(incident._id)}` });
  res.status(201).json({ incident });
}));
router.get("/admin/security/incidents", authorizeRoles(...adminRoles), route(async (_req, res) => {
  const incidents = await InstitutionalComplianceCase.find({ caseType: { $in: ["personal_data_breach", "security_incident"] } }).sort({ createdAt: -1 }).limit(200).lean(); res.json({ incidents });
}));
router.patch("/admin/security/incidents/:incidentId", authorizeRoles(...adminRoles), route(async (req, res) => {
  const incident: any = await InstitutionalComplianceCase.findById(objectId(req.params.incidentId)); if (!incident || !["personal_data_breach", "security_incident"].includes(incident.caseType)) throw AppError.notFound("Security incident not found");
  if (incident.reportedBy === actor(req)) throw AppError.forbidden("Maker-checker: incident reporter cannot independently review or close their own incident");
  const input = z.object({ status: z.enum(["triage", "under_review", "in_progress", "contained", "escalated", "closed"]), notes: z.string().min(5).max(3000), containmentActions: z.array(z.string().min(5).max(1000)).optional(), regulatoryNotificationStatus: z.enum(["not_assessed", "required", "not_required", "submitted"]).optional(), regulatoryNotificationReference: z.string().regex(/^private:\/\/institutional-evidence\/[a-f0-9]{24}$/i).optional() }).parse(req.body);
  const incidentTransitions: Record<string, string[]> = { triage: ["under_review", "in_progress", "contained", "escalated"], under_review: ["in_progress", "contained", "escalated"], in_progress: ["contained", "escalated"], contained: ["escalated", "closed"], escalated: ["under_review", "in_progress", "contained", "closed"], overdue: ["under_review", "in_progress", "contained", "escalated"] };
  if (!(incidentTransitions[incident.status] || []).includes(input.status)) throw AppError.badRequest(`Invalid incident transition: ${incident.status} → ${input.status}`);
  if (input.regulatoryNotificationStatus === "submitted" && !input.regulatoryNotificationReference) throw AppError.badRequest("Private regulator notification evidence reference is required");
  if (input.regulatoryNotificationReference && incident.partnerId) await requireInstitutionalEvidence(incident.partnerId, input.regulatoryNotificationReference);
  const finalNotificationStatus = input.regulatoryNotificationStatus || incident.regulatoryNotificationStatus;
  if (input.status === "closed" && ["not_assessed", "required"].includes(finalNotificationStatus)) throw AppError.forbidden("Resolve the regulatory notification assessment before closing the incident");
  incident.status = input.status; incident.reviewedBy = actor(req); incident.reviewedAt = new Date(); incident.reviewNotes = input.notes;
  if (input.containmentActions) incident.containmentActions = [...(incident.containmentActions || []), ...input.containmentActions];
  if (input.regulatoryNotificationStatus) incident.regulatoryNotificationStatus = input.regulatoryNotificationStatus;
  if (input.regulatoryNotificationReference) incident.regulatoryNotificationReference = input.regulatoryNotificationReference;
  if (input.status === "closed") incident.closedAt = new Date(); await incident.save();
  await audit(req, `security_incident.${input.status}`, "compliance_case", String(incident._id), incident.partnerId ? String(incident.partnerId) : undefined);
  if (input.status === "escalated") { const superAdmins: any[] = await User.find({ role: "super_admin" }).select("_id").lean(); await enqueueNotification({ eventType: "institutional.security_incident_escalated", source: "institutional", recipients: superAdmins.map(u => String(u._id)), title: "Security incident escalated", message: "A security incident has been escalated for super-administrator attention.", severity: "critical", resourceId: String(incident._id), resourceUrl: "/admin/institutions", idempotencyKey: `security-incident-escalated:${String(incident._id)}` }); }
  res.json({ incident });
}));

router.post("/providers/seed-catalogue", authorizeRoles(...adminRoles), route(async (req, res) => {
  const providers = [
    { providerCode: "safaricom-ke", displayName: "Safaricom Kenya", country: "KE", notes: "Official public developer portal documents Daraja APIs, primarily payment integration. SIMTRACE subscriber/device data access is not established by this catalogue." },
    { providerCode: "airtel-ke", displayName: "Airtel Kenya", country: "KE", notes: "Airtel Africa developer portal supports country-specific API product onboarding; product availability and authorization must be confirmed with Airtel Kenya." },
    { providerCode: "telkom-ke", displayName: "Telkom Kenya", country: "KE", notes: "No verified public SIMTRACE-compatible developer API documentation was established during this implementation. Partner engagement required." },
  ];
  const result = await Promise.all(providers.map(p => TelecomProviderIntegration.findOneAndUpdate({ providerCode: p.providerCode }, { $setOnInsert: { ...p, onboardingStatus: "not_started", updatedBy: actor(req) } }, { upsert: true, new: true })));
  await audit(req, "provider.catalogue_seeded", "provider_catalogue", undefined, undefined, "recorded", undefined, { providers: result.map(p => p.providerCode) }); res.json({ providers: result });
}));
router.get("/providers", authorizeRoles(...adminRoles), route(async (_req, res) => { const providers = await TelecomProviderIntegration.find().select("-sandboxSecretRef -productionSecretRef -webhookSecretRef").sort({ displayName: 1 }).lean(); res.json({ providers }); }));
router.patch("/admin/providers/:providerId/onboarding", authorizeRoles(...adminRoles), route(async (req, res) => {
  const provider: any = await TelecomProviderIntegration.findById(objectId(req.params.providerId)); if (!provider) throw AppError.notFound("Provider not found");
  const input = z.object({ onboardingStatus: z.enum(["not_started", "documentation_review", "application_submitted", "provider_review", "credentials_pending", "sandbox_configured", "sandbox_testing", "production_approval", "active", "suspended"]), partnerId: z.string().optional(), approvedProducts: z.array(z.string().max(100)).max(30).optional(), notes: z.string().max(2000).optional(), sandboxSecretRef: z.string().max(200).optional(), productionSecretRef: z.string().max(200).optional(), webhookSecretRef: z.string().max(200).optional(), sandboxBaseUrl: z.string().url().refine(value => value.startsWith("https://"), "HTTPS is required").optional(), productionBaseUrl: z.string().url().refine(value => value.startsWith("https://"), "HTTPS is required").optional() }).parse(req.body);
  const providerTransitions: Record<string, string[]> = { not_started: ["documentation_review", "suspended"], documentation_review: ["application_submitted", "not_started", "suspended"], application_submitted: ["provider_review", "suspended"], provider_review: ["credentials_pending", "application_submitted", "suspended"], credentials_pending: ["sandbox_configured", "suspended"], sandbox_configured: ["sandbox_testing", "suspended"], sandbox_testing: ["production_approval", "sandbox_configured", "suspended"], production_approval: ["active", "suspended"], active: ["suspended"], suspended: ["documentation_review", "provider_review"] };
  if (provider.onboardingStatus !== input.onboardingStatus && !(providerTransitions[provider.onboardingStatus] || []).includes(input.onboardingStatus)) throw AppError.badRequest(`Invalid provider onboarding transition: ${provider.onboardingStatus} → ${input.onboardingStatus}`);
  if (input.onboardingStatus === "active") {
    if (!provider.productionApprovedBy || !provider.productionApprovedAt) throw AppError.forbidden("Production activation requires the explicit production approval endpoint");
    const adapter = getTelecomProviderAdapter(provider.providerCode);
    if (adapter instanceof UnconfiguredTelecomAdapter) throw new AppError("No provider-specific adapter has been implemented and certified; production activation remains blocked.", 409, "TELECOM_ADAPTER_NOT_CONFIGURED");
    if (!provider.partnerId || !provider.agreementIds?.length) throw AppError.forbidden("Production activation requires a linked institution and active telecom agreements");
    const linkedPartner: any = await InstitutionalPartner.findById(provider.partnerId).lean();
    if (!hasActiveInstitution(linkedPartner)) throw AppError.forbidden("Linked telecom institution is not currently active and verified");
    await assertCurrentPartnerEvidence(linkedPartner);
    const liveAgreements: any[] = await InstitutionalAgreement.find({ _id: { $in: provider.agreementIds }, partnerId: provider.partnerId, category: "telecom_integration", status: "active", effectiveAt: { $lte: new Date() }, expiresAt: { $gt: new Date() } }).lean();
    if (liveAgreements.length !== provider.agreementIds.length) throw AppError.forbidden("All provider agreements must remain active at production activation");
    for (const agreement of liveAgreements) await assertAgreementEvidence(provider.partnerId, agreement);
    if (provider.productionApprovedBy === actor(req)) throw AppError.forbidden("Production approver and production activator must be different operators");
  }
  if (input.partnerId) {
    const linked: any = await InstitutionalPartner.findById(objectId(input.partnerId)).lean();
    if (!linked || linked.category !== "telecom" || !hasActiveInstitution(linked)) throw AppError.forbidden("Provider must be linked to a currently active, verified telecom institution");
    provider.partnerId = linked._id;
  }
  Object.assign(provider, { ...input, updatedBy: actor(req) }); await provider.save(); await audit(req, `provider.${input.onboardingStatus}`, "provider", String(provider._id));
  if (provider.partnerId) { const providerPartner: any = await InstitutionalPartner.findById(provider.partnerId).select("ownerUserIds createdBy").lean(); await enqueueNotification({ eventType: "institutional.provider_status", source: "institutional", recipients: [...new Set([...(providerPartner?.ownerUserIds || []), providerPartner?.createdBy].filter((id): id is string => typeof id === "string" && id.length > 0))], title: "Telecom integration onboarding updated", message: `Provider onboarding status is now ${input.onboardingStatus.replaceAll("_", " ")}.`, severity: ["suspended"].includes(input.onboardingStatus) ? "warning" : "info", resourceId: String(provider._id), resourceUrl: "/institutional", idempotencyKey: `institutional-provider-status:${String(provider._id)}:${input.onboardingStatus}:${Date.now()}` }); }
  const providerView: any = provider.toObject(); delete providerView.sandboxSecretRef; delete providerView.productionSecretRef; delete providerView.webhookSecretRef;
  res.json({ provider: providerView });
}));
router.post("/admin/providers/:providerId/approve-production", authorizeRoles("super_admin"), route(async (req, res) => {
  const provider: any = await TelecomProviderIntegration.findById(objectId(req.params.providerId)); if (!provider) throw AppError.notFound("Provider not found");
  if (provider.onboardingStatus !== "production_approval") throw AppError.forbidden("Provider must complete sandbox testing and enter production approval before activation review");
  const input = z.object({ partnerId: z.string().min(3), evidenceReference: z.string().regex(/^private:\/\/institutional-evidence\/[a-f0-9]{24}$/i).max(300), agreementIds: z.array(z.string()).min(1), approvedProducts: z.array(z.string()).min(1) }).parse(req.body);
  const partner: any = await InstitutionalPartner.findById(objectId(input.partnerId)).lean();
  if (!partner || partner.category !== "telecom" || !hasActiveInstitution(partner)) throw AppError.forbidden("A currently verified and active telecom institution must be linked");
  await assertCurrentPartnerEvidence(partner); await requireInstitutionalEvidence(partner._id, input.evidenceReference);
  const agreements: any[] = await InstitutionalAgreement.find({ _id: { $in: input.agreementIds.map(objectId) }, partnerId: partner._id, category: "telecom_integration", status: "active", effectiveAt: { $lte: new Date() }, expiresAt: { $gt: new Date() } }).lean();
  if (agreements.length !== input.agreementIds.length) throw AppError.forbidden("Every production product must be backed by an active telecom agreement for this provider");
  for (const agreement of agreements) await assertAgreementEvidence(partner._id, agreement);
  if (!provider.approvedProducts?.length || input.approvedProducts.some(product => !provider.approvedProducts.includes(product))) throw AppError.forbidden("Production products must be a subset of products recorded during provider onboarding");
  if (provider.updatedBy === actor(req)) throw AppError.forbidden("Maker-checker: provider onboarding operator cannot approve production activation");
  provider.partnerId = partner._id;
  provider.agreementIds = input.agreementIds.map(objectId); provider.approvedProducts = input.approvedProducts; provider.productionApprovedBy = actor(req); provider.productionApprovedAt = new Date(); provider.onboardingStatus = "production_approval"; provider.notes = `${provider.notes || ""}\nProduction approval evidence: ${input.evidenceReference}`.trim(); await provider.save();
  await audit(req, "provider.production_approved", "provider", String(provider._id));
  await enqueueNotification({ eventType: "institutional.provider_production_approved", source: "institutional", recipients: [partner.createdBy], title: "Telecom provider production approval recorded", message: "Production approval evidence has been recorded. The provider remains behind a separate activation step until the approved operator completes it.", severity: "warning", resourceId: String(provider._id), resourceUrl: "/institutional", idempotencyKey: `institutional-provider-production-approved:${String(provider._id)}` });
  const providerView: any = provider.toObject(); delete providerView.sandboxSecretRef; delete providerView.productionSecretRef; delete providerView.webhookSecretRef;
  res.json({ provider: providerView });
}));
router.post("/providers/:providerCode/webhooks/:eventType", route(async (req, res) => {
  // No provider webhook is accepted until a provider-specific signature adapter is configured.
  const provider = await TelecomProviderIntegration.findOne({ providerCode: req.params.providerCode });
  if (!provider || provider.onboardingStatus !== "active") throw AppError.forbidden("Provider webhook endpoint is not active");
  res.status(501).json({ error: "Provider-specific signature verification is not configured; event rejected without processing" });
}));
router.get("/audit", authorizeRoles(...adminRoles), route(async (req, res) => { const events = await InstitutionalAuditEvent.find().sort({ occurredAt: -1 }).limit(Math.min(Number(req.query.limit) || 100, 500)).lean(); res.json({ events }); }));

export default router;
