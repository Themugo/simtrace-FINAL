import crypto from "node:crypto";
import mongoose from "mongoose";
import { GovernmentAdoption, GovernanceUnit } from "../../models/lawEnforcementGovernance.model.js";
import { appendGovernanceEvent } from "./adoption.service.js";
import {
  GovernmentOfficerIdentity, OfficerInvitation, GovernmentOfficerAppointment,
  GovernmentOfficerAssignment, OfficerSupervisorRelationship, OfficerRoleGrant,
} from "../../models/lawEnforcementOfficer.model.js";

const uuid = () => crypto.randomUUID();
const sha = (v: string) => crypto.createHash("sha256").update(v).digest("hex");
function personnelDigest(value: string) {
  const key = process.env.OFFICER_IDENTIFIER_HMAC_KEY;
  if (!key || key.length < 32) throw new Error("OFFICER_IDENTIFIER_HMAC_KEY must be provisioned with at least 32 characters");
  return crypto.createHmac("sha256", key).update(value.normalize("NFKC").trim().toUpperCase()).digest("hex");
}
function assertDigest(value: string) { if (!/^[a-f0-9]{64}$/.test(value)) throw new Error("A valid SHA-256 evidence digest is required"); }
async function assertAuthorityActive(authorityId: string) {
  const authority = await GovernmentAdoption.findOne({ authorityId, state: "ACTIVE", expiresAt: { $gt: new Date() } }).lean();
  if (!authority) throw new Error("Government authority is not active; officer governance remains disabled");
  return authority;
}
export interface OfficerActor { userId: string; officerId: string; authorityId: string; roleCode: string; scopeUnitIds: string[]; }

async function activateDueAssignmentsForOfficer(officerId: string, authorityId: string) {
  const due = await GovernmentOfficerAssignment.findOne({ officerId, authorityId, status: "SCHEDULED", effectiveFrom: { $lte: new Date() } }).lean();
  if (!due) return;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const scheduled = await GovernmentOfficerAssignment.findOne({ assignmentId: due.assignmentId, status: "SCHEDULED", effectiveFrom: { $lte: new Date() } }).session(session);
      if (!scheduled) return;
      if (scheduled.previousAssignmentId) {
        const previous = await GovernmentOfficerAssignment.findOne({ assignmentId: scheduled.previousAssignmentId, officerId, status: "ACTIVE" }).session(session);
        if (previous) {
          previous.status = "TRANSFERRED"; previous.effectiveTo = scheduled.effectiveFrom; previous.version += 1;
          await previous.save({ session });
        }
      }
      scheduled.status = "ACTIVE"; scheduled.version += 1; await scheduled.save({ session });
      await appendGovernanceEvent({ eventType: "OFFICER_SCHEDULED_ASSIGNMENT_ACTIVATED", actorId: "SYSTEM_EFFECTIVE_DATE_PROCESSOR", resourceType: "OFFICER_ASSIGNMENT", resourceId: scheduled.assignmentId, payload: { officerId, unitId: scheduled.unitId, effectiveFrom: scheduled.effectiveFrom.toISOString() }, session });
    });
  } finally { await session.endSession(); }
}
export async function resolveOfficerActor(userId: string, requiredRoles: string[], targetUnitId?: string): Promise<OfficerActor> {
  const identity = await GovernmentOfficerIdentity.findOne({ linkedUserId: userId, status: "VERIFIED" }).lean();
  if (!identity) throw new Error("A verified government officer identity linked to this account is required");
  await assertAuthorityActive(identity.authorityId);
  await activateDueAssignmentsForOfficer(identity.officerId, identity.authorityId);
  const now = new Date();
  const assignment = await GovernmentOfficerAssignment.findOne({ officerId: identity.officerId, authorityId: identity.authorityId, status: "ACTIVE", effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }).lean();
  if (!assignment) throw new Error("No current approved officer assignment");
  const appointment = await GovernmentOfficerAppointment.findOne({ officerId: identity.officerId, authorityId: identity.authorityId, status: "ACTIVE", effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }).lean();
  if (!appointment) throw new Error("No current approved government appointment");
  const grants = await OfficerRoleGrant.find({ officerId: identity.officerId, authorityId: identity.authorityId, status: "ACTIVE", effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }).lean();
  const grant = grants.find(g => requiredRoles.includes(g.roleCode) && g.scopeUnitIds.includes(assignment.unitId) && (!targetUnitId || g.scopeUnitIds.includes(targetUnitId)));
  if (!grant) throw new Error("Officer lacks the required active role and command scope");
  return { userId, officerId: identity.officerId, authorityId: identity.authorityId, roleCode: grant.roleCode, scopeUnitIds: grant.scopeUnitIds };
}
export async function createOfficerInvitation(input: {
  authorityId: string; agencyId: string; countryCode: string; jurisdictionCode: string;
  unitId: string; personnelIdentifier: string; legalName: string; expiresAt: Date;
}, actor: OfficerActor) {
  if (actor.authorityId !== input.authorityId || !actor.scopeUnitIds.includes(input.unitId)) throw new Error("Invitation is outside actor command scope");
  await assertAuthorityActive(input.authorityId);
  const unit = await GovernanceUnit.findOne({ unitId: input.unitId, authorityId: input.authorityId, status: "ACTIVE" }).lean();
  if (!unit) throw new Error("Target institutional unit is not active");
  if (!input.personnelIdentifier.trim() || !input.legalName.trim() || input.legalName.length > 160) throw new Error("Officer identity details are invalid");
  if (!(input.expiresAt instanceof Date) || input.expiresAt <= new Date() || input.expiresAt.getTime() > Date.now() + 7 * 86400000) throw new Error("Invitation expiry must be within seven days");
  const identifier = personnelDigest(input.personnelIdentifier);
  if (await GovernmentOfficerIdentity.findOne({ authorityId: input.authorityId, agencyId: input.agencyId, personnelIdDigest: identifier }).select("+personnelIdDigest").lean()) throw new Error("Officer personnel identifier already exists");
  const officerId = uuid(), invitationId = uuid(), token = crypto.randomBytes(32).toString("base64url");
  await GovernmentOfficerIdentity.create({ officerId, authorityId: input.authorityId, agencyId: input.agencyId, countryCode: input.countryCode, jurisdictionCode: input.jurisdictionCode, personnelIdDigest: identifier, personnelIdLast4: input.personnelIdentifier.slice(-4), legalName: input.legalName.trim(), status: "INVITED", version: 1 });
  await OfficerInvitation.create({ invitationId, officerId, tokenDigest: sha(token), invitedBy: actor.userId, authorityId: input.authorityId, unitId: input.unitId, expiresAt: input.expiresAt });
  await appendGovernanceEvent({ eventType: "OFFICER_INVITED", actorId: actor.userId, resourceType: "OFFICER_IDENTITY", resourceId: officerId, payload: { invitationId, unitId: input.unitId, expiresAt: input.expiresAt.toISOString() } });
  return { officerId, invitationId, invitationToken: token, expiresAt: input.expiresAt };
}
export async function acceptOfficerInvitation(token: string, userId: string) {
  if (!token || token.length < 40 || token.length > 200 || !userId) throw new Error("Invalid invitation");
  const invitation = await OfficerInvitation.findOne({ tokenDigest: sha(token), acceptedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } });
  if (!invitation) throw new Error("Invitation is invalid, expired, used or revoked");
  await assertAuthorityActive(invitation.authorityId);
  const identity = await GovernmentOfficerIdentity.findOne({ officerId: invitation.officerId, status: "INVITED" });
  if (!identity || (identity.linkedUserId && identity.linkedUserId !== userId)) throw new Error("Officer identity cannot be linked to this account");
  const alreadyLinked = await GovernmentOfficerIdentity.findOne({ linkedUserId: userId }).lean();
  if (alreadyLinked) throw new Error("This account is already linked to an officer identity");
  identity.linkedUserId = userId; identity.status = "PENDING_IDENTITY_VERIFICATION"; identity.version += 1; await identity.save();
  invitation.acceptedAt = new Date(); await invitation.save();
  await appendGovernanceEvent({ eventType: "OFFICER_INVITATION_ACCEPTED", actorId: userId, resourceType: "OFFICER_IDENTITY", resourceId: identity.officerId, payload: { invitationId: invitation.invitationId } });
  return { officerId: identity.officerId, status: identity.status };
}
export async function submitOfficerIdentityEvidence(officerId: string, userId: string, evidence: { reference: string; sha256: string; classification: "IDENTITY" | "APPOINTMENT" | "ASSIGNMENT" | "OTHER" }[]) {
  if (!evidence.length || evidence.length > 10) throw new Error("One to ten evidence references are required");
  evidence.forEach(e => { assertDigest(e.sha256); if (!e.reference || e.reference.length > 300 || e.classification !== "IDENTITY") throw new Error("Invalid identity evidence reference"); });
  const identity = await GovernmentOfficerIdentity.findOne({ officerId, linkedUserId: userId, status: "PENDING_IDENTITY_VERIFICATION" });
  if (!identity) throw new Error("Officer identity is not eligible to submit evidence");
  await assertAuthorityActive(identity.authorityId);
  identity.evidence = evidence; identity.status = "IDENTITY_EVIDENCE_SUBMITTED"; identity.version += 1; await identity.save();
  await appendGovernanceEvent({ eventType: "OFFICER_IDENTITY_EVIDENCE_SUBMITTED", actorId: userId, resourceType: "OFFICER_IDENTITY", resourceId: officerId, payload: { evidenceDigests: evidence.map(e => e.sha256), version: identity.version } });
  return { officerId, status: identity.status };
}
export async function verifyOfficerIdentity(officerId: string, actor: OfficerActor, input: { method: "GOVERNMENT_REGISTRY" | "OFFICIAL_DOCUMENT" | "MANUAL_DUAL_REVIEW"; reference: string; evidenceDigest: string; secondReviewerId: string }) {
  assertDigest(input.evidenceDigest);
  if (!input.reference || input.reference.length > 300 || !input.secondReviewerId || input.secondReviewerId === actor.userId) throw new Error("Independent verification review is required");
  const identity = await GovernmentOfficerIdentity.findOne({ officerId, authorityId: actor.authorityId, status: "IDENTITY_EVIDENCE_SUBMITTED" });
  if (!identity) throw new Error("Officer identity is not awaiting verification");
  const invitation = await OfficerInvitation.findOne({ officerId, authorityId: actor.authorityId, acceptedAt: { $ne: null } }).lean();
  if (!invitation || !actor.scopeUnitIds.includes(invitation.unitId)) throw new Error("Officer identity is outside verifier command scope");
  const independentReviewer = await GovernmentOfficerIdentity.findOne({ linkedUserId: input.secondReviewerId, authorityId: actor.authorityId, status: "VERIFIED" }).lean();
  if (!independentReviewer || independentReviewer.officerId === actor.officerId) throw new Error("Independent reviewer must be a different verified government officer");
  const reviewerGrant = await OfficerRoleGrant.findOne({ officerId: independentReviewer.officerId, authorityId: actor.authorityId, roleCode: { $in: ["IDENTITY_VERIFIER", "NATIONAL_COMMAND_ADMIN"] }, status: "ACTIVE", scopeUnitIds: invitation.unitId, effectiveFrom: { $lte: new Date() } }).lean();
  if (!reviewerGrant || (reviewerGrant.effectiveTo && reviewerGrant.effectiveTo <= new Date())) throw new Error("Independent reviewer lacks active identity-verification authority for this unit");
  identity.status = "VERIFIED"; identity.verificationMethod = input.method; identity.verificationReference = input.reference; identity.verifiedBy = actor.userId; identity.verifiedAt = new Date(); identity.version += 1;
  await identity.save();
  await appendGovernanceEvent({ eventType: "OFFICER_IDENTITY_VERIFIED", actorId: actor.userId, resourceType: "OFFICER_IDENTITY", resourceId: officerId, payload: { method: input.method, evidenceDigest: input.evidenceDigest, independentReviewerId: input.secondReviewerId, version: identity.version } });
  return { officerId, status: identity.status, verifiedAt: identity.verifiedAt };
}
export async function submitAppointment(input: { appointmentId?: string; officerId: string; authorityId: string; agencyId: string; appointmentType: string; rankCode: string; effectiveFrom: Date; effectiveTo?: Date; evidenceDigest: string }, actor: OfficerActor) {
  assertDigest(input.evidenceDigest); await assertAuthorityActive(input.authorityId);
  if (actor.authorityId !== input.authorityId) throw new Error("Appointment is outside actor authority");
  const invitation = await OfficerInvitation.findOne({ officerId: input.officerId, authorityId: input.authorityId }).lean();
  if (!invitation || !actor.scopeUnitIds.includes(invitation.unitId)) throw new Error("Appointment is outside actor command scope");
  const identity = await GovernmentOfficerIdentity.findOne({ officerId: input.officerId, authorityId: input.authorityId, status: "VERIFIED" }).lean();
  if (!identity || identity.agencyId !== input.agencyId) throw new Error("Verified officer identity and matching agency are required");
  if (input.effectiveTo && input.effectiveTo <= input.effectiveFrom) throw new Error("Appointment dates are invalid");
  const appointmentId = input.appointmentId || uuid();
  const appointment = await GovernmentOfficerAppointment.create({ ...input, appointmentId, status: "PENDING", submittedBy: actor.userId, evidence: [{ reference: `sha256:${input.evidenceDigest}`, sha256: input.evidenceDigest, classification: "APPOINTMENT" }], version: 1 });
  await appendGovernanceEvent({ eventType: "OFFICER_APPOINTMENT_SUBMITTED", actorId: actor.userId, resourceType: "OFFICER_APPOINTMENT", resourceId: appointmentId, payload: { officerId: input.officerId, agencyId: input.agencyId, rankCode: input.rankCode, effectiveFrom: input.effectiveFrom.toISOString() } });
  return appointment;
}
export async function approveAppointment(appointmentId: string, actor: OfficerActor) {
  const appointment = await GovernmentOfficerAppointment.findOne({ appointmentId, authorityId: actor.authorityId, status: "PENDING" });
  if (!appointment || appointment.submittedBy === actor.userId) throw new Error("Appointment is unavailable or submitter cannot approve it");
  const invitation = await OfficerInvitation.findOne({ officerId: appointment.officerId, authorityId: actor.authorityId }).lean();
  if (!invitation || !actor.scopeUnitIds.includes(invitation.unitId)) throw new Error("Appointment is outside approver command scope");
  const identity = await GovernmentOfficerIdentity.findOne({ officerId: appointment.officerId, status: "VERIFIED" }).lean();
  if (!identity) throw new Error("Officer identity is not verified");
  appointment.status = "APPROVED"; appointment.approvedBy = actor.userId; appointment.approvedAt = new Date(); appointment.version += 1; await appointment.save();
  await appendGovernanceEvent({ eventType: "OFFICER_APPOINTMENT_APPROVED", actorId: actor.userId, resourceType: "OFFICER_APPOINTMENT", resourceId: appointmentId, payload: { officerId: appointment.officerId, version: appointment.version } });
  return appointment;
}
export async function submitAssignment(input: { officerId: string; authorityId: string; agencyId: string; unitId: string; stationId?: string; assignmentType: string; appointmentId: string; effectiveFrom: Date; effectiveTo?: Date; previousAssignmentId?: string; transferReasonDigest?: string }, actor: OfficerActor) {
  await assertAuthorityActive(input.authorityId);
  if (actor.authorityId !== input.authorityId || !actor.scopeUnitIds.includes(input.unitId)) throw new Error("Assignment is outside actor command scope");
  const [identity, appointment, unit] = await Promise.all([
    GovernmentOfficerIdentity.findOne({ officerId: input.officerId, authorityId: input.authorityId, status: "VERIFIED" }).lean(),
    GovernmentOfficerAppointment.findOne({ appointmentId: input.appointmentId, officerId: input.officerId, authorityId: input.authorityId, status: { $in: ["APPROVED","ACTIVE"] } }).lean(),
    GovernanceUnit.findOne({ unitId: input.unitId, authorityId: input.authorityId, status: "ACTIVE" }).lean(),
  ]);
  if (!identity || identity.agencyId !== input.agencyId || !appointment || !unit) throw new Error("Verified officer, approved appointment and active command unit are required");
  if (input.stationId && input.stationId !== input.unitId) {
    const station = await GovernanceUnit.findOne({ unitId: input.stationId, authorityId: input.authorityId, unitType: "STATION", status: "ACTIVE" }).lean();
    if (!station || station.parentUnitId !== input.unitId) throw new Error("Station must be an active child of the assigned command unit");
  }
  if (input.effectiveTo && input.effectiveTo <= input.effectiveFrom) throw new Error("Assignment dates are invalid");
  if (input.previousAssignmentId) {
    if (!input.transferReasonDigest) throw new Error("Transfer reason evidence is required");
    assertDigest(input.transferReasonDigest);
    const previous = await GovernmentOfficerAssignment.findOne({ assignmentId: input.previousAssignmentId, officerId: input.officerId, authorityId: input.authorityId, status: "ACTIVE" }).lean();
    if (!previous) throw new Error("Previous active assignment was not found");
  }
  const assignmentId = uuid();
  const assignment = await GovernmentOfficerAssignment.create({ ...input, assignmentId, status: "PENDING_APPROVAL", submittedBy: actor.userId, version: 1 });
  await appendGovernanceEvent({ eventType: "OFFICER_ASSIGNMENT_SUBMITTED", actorId: actor.userId, resourceType: "OFFICER_ASSIGNMENT", resourceId: assignmentId, payload: { officerId: input.officerId, unitId: input.unitId, previousAssignmentId: input.previousAssignmentId ?? null } });
  return assignment;
}

export async function approveAssignment(assignmentId: string, actor: OfficerActor) {
  const session = await mongoose.startSession();
  let approved: any;
  try {
    await session.withTransaction(async () => {
      const assignment = await GovernmentOfficerAssignment.findOne({ assignmentId, authorityId: actor.authorityId, status: "PENDING_APPROVAL" }).session(session);
      if (!assignment || assignment.submittedBy === actor.userId || !actor.scopeUnitIds.includes(assignment.unitId)) throw new Error("Assignment is unavailable, out of scope, or self-approval was attempted");
      const now = new Date();
      const [identity, appointment, unit] = await Promise.all([
        GovernmentOfficerIdentity.findOne({ officerId: assignment.officerId, status: "VERIFIED" }).session(session).lean(),
        GovernmentOfficerAppointment.findOne({ appointmentId: assignment.appointmentId, status: { $in: ["APPROVED","ACTIVE"] }, effectiveFrom: { $lte: assignment.effectiveFrom }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: assignment.effectiveFrom } }] }).session(session).lean(),
        GovernanceUnit.findOne({ unitId: assignment.unitId, authorityId: assignment.authorityId, status: "ACTIVE" }).session(session).lean(),
      ]);
      if (!identity || !appointment || !unit || assignment.effectiveFrom < now) throw new Error("Identity, appointment, unit or effective-date validation failed");
      if (assignment.previousAssignmentId) {
        const previous = await GovernmentOfficerAssignment.findOne({ assignmentId: assignment.previousAssignmentId, officerId: assignment.officerId, status: "ACTIVE" }).session(session);
        if (!previous) throw new Error("Previous assignment is no longer active");
        if (assignment.effectiveFrom <= now) {
          previous.status = "TRANSFERRED"; previous.effectiveTo = assignment.effectiveFrom; previous.version += 1; await previous.save({ session });
        }
      } else {
        const conflict = await GovernmentOfficerAssignment.findOne({ officerId: assignment.officerId, status: "ACTIVE", effectiveFrom: { $lte: assignment.effectiveFrom }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: assignment.effectiveFrom } }] }).session(session).lean();
        if (conflict) throw new Error("Officer already has a conflicting active assignment");
      }
      assignment.status = assignment.effectiveFrom > now ? "SCHEDULED" : "ACTIVE";
      assignment.approvedBy = actor.userId; assignment.approvedAt = now; assignment.version += 1; await assignment.save({ session });
      await appendGovernanceEvent({ eventType: "OFFICER_ASSIGNMENT_APPROVED", actorId: actor.userId, resourceType: "OFFICER_ASSIGNMENT", resourceId: assignmentId, payload: { officerId: assignment.officerId, unitId: assignment.unitId, status: assignment.status, version: assignment.version }, session });
      approved = assignment.toObject();
    });
  } finally { await session.endSession(); }
  return approved;
}

export async function createSupervisorRelationship(input: { supervisorOfficerId: string; subordinateOfficerId?: string; unitId: string; relationshipType: string; effectiveFrom: Date }, actor: OfficerActor) {
  if (!actor.scopeUnitIds.includes(input.unitId)) throw new Error("Supervisor relationship is outside actor scope");
  if (input.supervisorOfficerId === input.subordinateOfficerId) throw new Error("An officer cannot supervise themselves");
  const [supervisor, subordinate] = await Promise.all([
    GovernmentOfficerAssignment.findOne({ officerId: input.supervisorOfficerId, unitId: input.unitId, status: "ACTIVE" }).lean(),
    input.subordinateOfficerId ? GovernmentOfficerAssignment.findOne({ officerId: input.subordinateOfficerId, unitId: input.unitId, status: "ACTIVE" }).lean() : Promise.resolve(true),
  ]);
  if (!supervisor || !subordinate) throw new Error("Supervisor and subordinate must have active assignments in the approved unit");
  const relationshipId = uuid();
  const relationship = await OfficerSupervisorRelationship.create({ relationshipId, ...input, status: "PENDING_APPROVAL", submittedBy: actor.userId, version: 1 });
  await appendGovernanceEvent({ eventType: "OFFICER_SUPERVISOR_RELATIONSHIP_SUBMITTED", actorId: actor.userId, resourceType: "OFFICER_SUPERVISOR_RELATIONSHIP", resourceId: relationshipId, payload: { supervisorOfficerId: input.supervisorOfficerId, subordinateOfficerId: input.subordinateOfficerId ?? null, unitId: input.unitId } });
  return relationship;
}
export async function approveSupervisorRelationship(relationshipId: string, actor: OfficerActor) {
  const rel = await OfficerSupervisorRelationship.findOne({ relationshipId, status: "PENDING_APPROVAL", unitId: { $in: actor.scopeUnitIds } });
  if (!rel || rel.submittedBy === actor.userId) throw new Error("Relationship unavailable, outside scope or self-approval attempted");
  rel.status = "ACTIVE"; rel.approvedBy = actor.userId; rel.version += 1; await rel.save();
  await appendGovernanceEvent({ eventType: "OFFICER_SUPERVISOR_RELATIONSHIP_APPROVED", actorId: actor.userId, resourceType: "OFFICER_SUPERVISOR_RELATIONSHIP", resourceId: relationshipId, payload: { version: rel.version } });
  return rel;
}

export async function getOfficerCommandChain(officerId: string) {
  const now = new Date();
  const identity = await GovernmentOfficerIdentity.findOne({ officerId, status: "VERIFIED" }).select("officerId authorityId agencyId jurisdictionCode").lean();
  if (!identity) throw new Error("Officer identity is not verified");
  await assertAuthorityActive(identity.authorityId);
  await activateDueAssignmentsForOfficer(identity.officerId, identity.authorityId);
  const assignment = await GovernmentOfficerAssignment.findOne({ officerId, authorityId: identity.authorityId, status: "ACTIVE", effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }).lean();
  if (!assignment) throw new Error("Officer has no valid active assignment");
  const unit = await GovernanceUnit.findOne({ unitId: assignment.unitId, authorityId: identity.authorityId, status: "ACTIVE" }).lean();
  if (!unit) throw new Error("Command unit is inactive or missing");
  const relationships = await OfficerSupervisorRelationship.find({ unitId: assignment.unitId, status: "ACTIVE", effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }).select("supervisorOfficerId subordinateOfficerId relationshipType").lean();
  return { officerId, assignmentId: assignment.assignmentId, unitId: unit.unitId, unitType: unit.unitType, parentUnitId: unit.parentUnitId ?? null, supervisorRelationships: relationships.filter(r => !r.subordinateOfficerId || r.subordinateOfficerId === officerId) };
}

export async function revokeOfficerAuthority(officerId: string, actor: OfficerActor, reasonDigest: string, status: "SUSPENDED" | "REVOKED") {
  assertDigest(reasonDigest);
  const identity = await GovernmentOfficerIdentity.findOne({ officerId, authorityId: actor.authorityId, status: { $in: ["VERIFIED","SUSPENDED"] } });
  const currentAssignment = await GovernmentOfficerAssignment.findOne({ officerId, authorityId: actor.authorityId, status: { $in: ["ACTIVE","SCHEDULED"] } }).lean();
  if (!identity || !currentAssignment || !actor.scopeUnitIds.includes(currentAssignment.unitId)) throw new Error("Officer is unavailable or outside actor scope");
  identity.status = status; identity.version += 1; await identity.save();
  await GovernmentOfficerAssignment.updateMany({ officerId, authorityId: actor.authorityId, status: { $in: ["ACTIVE","SCHEDULED","PENDING_APPROVAL"] } }, { $set: { status: "REVOKED", effectiveTo: new Date() }, $inc: { version: 1 } });
  await GovernmentOfficerAppointment.updateMany({ officerId, authorityId: actor.authorityId, status: { $in: ["ACTIVE","APPROVED","PENDING"] } }, { $set: { status: status === "SUSPENDED" ? "SUSPENDED" : "REVOKED" }, $inc: { version: 1 } });
  await OfficerRoleGrant.updateMany({ officerId, authorityId: actor.authorityId, status: "ACTIVE" }, { $set: { status: "REVOKED", effectiveTo: new Date() }, $inc: { version: 1 } });
  await appendGovernanceEvent({ eventType: `OFFICER_${status}`, actorId: actor.userId, resourceType: "OFFICER_IDENTITY", resourceId: officerId, payload: { reasonDigest, version: identity.version } });
  return { officerId, status };
}
export async function listScopedOfficers(actor: OfficerActor, input: { unitId: string; status?: string; page?: number; pageSize?: number }) {
  if (!actor.scopeUnitIds.includes(input.unitId)) throw new Error("Officer search is outside actor scope");
  const page = Math.max(1, Math.min(100000, Math.floor(input.page || 1)));
  const pageSize = Math.max(1, Math.min(100, Math.floor(input.pageSize || 25)));
  const filter: Record<string, unknown> = { authorityId: actor.authorityId, status: input.status || { $ne: "REVOKED" } };
  const assignments = await GovernmentOfficerAssignment.find({ authorityId: actor.authorityId, unitId: input.unitId, status: { $in: ["ACTIVE","SCHEDULED","PENDING_APPROVAL"] } }).select("officerId").lean();
  filter.officerId = { $in: assignments.map(a => a.officerId) };
  const [items, total] = await Promise.all([
    GovernmentOfficerIdentity.find(filter).select("officerId legalName personnelIdLast4 status agencyId jurisdictionCode linkedUserId version").sort({ legalName: 1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    GovernmentOfficerIdentity.countDocuments(filter),
  ]);
  return { items, page, pageSize, total, pages: Math.ceil(total / pageSize) };
}


const DELEGABLE_OFFICER_ROLES = new Set(["REGIONAL_ADMIN","COUNTY_ADMIN","STATION_COMMANDER","STATION_ADMIN","SUPERVISOR","IDENTITY_VERIFIER","APPOINTMENT_APPROVER","ASSIGNMENT_APPROVER","SUPERVISOR_RELATIONSHIP_APPROVER","INVESTIGATING_OFFICER","READ_ONLY_OVERSIGHT"]);
export async function submitOfficerRoleGrant(input: { officerId: string; authorityId: string; roleCode: string; scopeUnitIds: string[]; effectiveFrom: Date; effectiveTo?: Date }, actor: OfficerActor) {
  if (!DELEGABLE_OFFICER_ROLES.has(input.roleCode)) throw new Error("This role cannot be delegated through ordinary command administration");
  if (actor.authorityId !== input.authorityId || !input.scopeUnitIds.length || input.scopeUnitIds.length > 100 || input.scopeUnitIds.some(id => !actor.scopeUnitIds.includes(id))) throw new Error("Role grant exceeds actor command scope");
  const identity = await GovernmentOfficerIdentity.findOne({ officerId: input.officerId, authorityId: input.authorityId, status: "VERIFIED" }).lean();
  const assignment = await GovernmentOfficerAssignment.findOne({ officerId: input.officerId, authorityId: input.authorityId, status: "ACTIVE" }).lean();
  if (!identity || !assignment || !input.scopeUnitIds.includes(assignment.unitId)) throw new Error("Target officer must have a verified identity and active assignment in the granted scope");
  if (input.effectiveTo && input.effectiveTo <= input.effectiveFrom) throw new Error("Role grant dates are invalid");
  const grantId = uuid();
  const grant = await OfficerRoleGrant.create({ grantId, ...input, status: "PENDING_APPROVAL", grantedBy: actor.userId, version: 1 });
  await appendGovernanceEvent({ eventType: "OFFICER_ROLE_GRANT_SUBMITTED", actorId: actor.userId, resourceType: "OFFICER_ROLE_GRANT", resourceId: grantId, payload: { officerId: input.officerId, roleCode: input.roleCode, scopeUnitIds: input.scopeUnitIds } });
  return grant;
}
export async function approveOfficerRoleGrant(grantId: string, actor: OfficerActor) {
  const grant = await OfficerRoleGrant.findOne({ grantId, authorityId: actor.authorityId, status: "PENDING_APPROVAL" });
  if (!grant || grant.grantedBy === actor.userId || grant.scopeUnitIds.some(id => !actor.scopeUnitIds.includes(id))) throw new Error("Role grant is unavailable, outside scope or self-approval attempted");
  if (!DELEGABLE_OFFICER_ROLES.has(grant.roleCode)) throw new Error("Protected role cannot be approved through this workflow");
  const identity = await GovernmentOfficerIdentity.findOne({ officerId: grant.officerId, status: "VERIFIED" }).lean();
  if (!identity) throw new Error("Target officer identity is no longer verified");
  grant.status = "ACTIVE"; grant.approvedBy = actor.userId; grant.version += 1; await grant.save();
  await appendGovernanceEvent({ eventType: "OFFICER_ROLE_GRANT_APPROVED", actorId: actor.userId, resourceType: "OFFICER_ROLE_GRANT", resourceId: grantId, payload: { officerId: grant.officerId, roleCode: grant.roleCode, scopeUnitIds: grant.scopeUnitIds, version: grant.version } });
  return grant;
}
export async function revokeOfficerRoleGrant(grantId: string, actor: OfficerActor, reasonDigest: string) {
  assertDigest(reasonDigest);
  const grant = await OfficerRoleGrant.findOne({ grantId, authorityId: actor.authorityId, status: "ACTIVE" });
  if (!grant || grant.scopeUnitIds.some(id => !actor.scopeUnitIds.includes(id))) throw new Error("Role grant is unavailable or outside actor scope");
  grant.status = "REVOKED"; grant.effectiveTo = new Date(); grant.version += 1; await grant.save();
  await appendGovernanceEvent({ eventType: "OFFICER_ROLE_GRANT_REVOKED", actorId: actor.userId, resourceType: "OFFICER_ROLE_GRANT", resourceId: grantId, payload: { reasonDigest, version: grant.version } });
  return grant;
}
