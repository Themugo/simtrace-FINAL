import { Router } from "express";
import { authenticate, type AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { getAdoptionStatus } from "../services/law-enforcement/adoption.service.js";
import { lookupCanonicalDevice, createInvestigationCase, listInvestigationCases, getInvestigationCase, transitionInvestigationCase, assignInvestigationCase, addInvestigationNote, getInvestigationChronology } from "../services/law-enforcement/investigation.service.js";
import {
  resolveOfficerActor, createOfficerInvitation, acceptOfficerInvitation, submitOfficerIdentityEvidence,
  verifyOfficerIdentity, submitAppointment, approveAppointment, submitAssignment, approveAssignment,
  createSupervisorRelationship, approveSupervisorRelationship, getOfficerCommandChain,
  revokeOfficerAuthority, listScopedOfficers, submitOfficerRoleGrant, approveOfficerRoleGrant, revokeOfficerRoleGrant,
} from "../services/law-enforcement/officer-governance.service.js";

const router = Router();
const ADOPTION_STATUS = "AWAITING_GOVERNMENT_ADOPTION" as const;
const asyncRoute = (fn: (req: AuthenticatedRequest, res: any) => Promise<unknown>) =>
  (req: AuthenticatedRequest, res: any, next: any) => { void fn(req, res).catch(next); };
const actor = (req: AuthenticatedRequest, roles: string[], unitId?: string) => {
  if (!req.user?.id) throw new Error("Authenticated account required");
  return resolveOfficerActor(req.user.id, roles, unitId);
};
const safeError = (res: any, error: unknown) => res.status(403).json({ error: "OFFICER_GOVERNANCE_DENIED", message: error instanceof Error ? error.message : "Request denied" });

router.get("/status", async (_req, res) => {
  try {
    const governance = await getAdoptionStatus();
    res.status(200).json({
      module: "SIMTRACE_LAW_ENFORCEMENT",
      adoptionStatus: governance.adoptionStatus || ADOPTION_STATUS,
      operationalAccessEnabled: false,
      officerGovernanceEnabled: governance.adoptionStatus === "ACTIVE",
      stationSelfRegistrationEnabled: false,
      officerSelfEnrolmentEnabled: false,
      personalDataDisclosureEnabled: false,
      liveLocationRequestsEnabled: false,
      message: "Law-enforcement operations and officer governance remain unavailable until formal government adoption and separate controlled release.",
    });
  } catch {
    res.status(200).json({
      module: "SIMTRACE_LAW_ENFORCEMENT", adoptionStatus: ADOPTION_STATUS,
      operationalAccessEnabled: false, officerGovernanceEnabled: false,
      stationSelfRegistrationEnabled: false, officerSelfEnrolmentEnabled: false,
      personalDataDisclosureEnabled: false, liveLocationRequestsEnabled: false,
      message: "Governance status could not be verified; access remains disabled.",
    });
  }
});

// All management routes require a persisted authenticated SIMTRACE session.
// Their service layer additionally requires a verified officer identity, an active
// government authority, a current assignment, a live role grant and command scope.
router.post("/officers/invitations/accept", authenticate, asyncRoute(async (req, res) => {
  const result = await acceptOfficerInvitation(String(req.body?.token || ""), req.user!.id);
  return res.status(200).json(result);
}));
router.post("/officers/invitations", authenticate, asyncRoute(async (req, res) => {
  const unitId = String(req.body?.unitId || "");
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN", "STATION_COMMANDER"], unitId);
  const result = await createOfficerInvitation({
    authorityId: String(req.body?.authorityId || ""), agencyId: String(req.body?.agencyId || ""),
    countryCode: String(req.body?.countryCode || ""), jurisdictionCode: String(req.body?.jurisdictionCode || ""),
    unitId, personnelIdentifier: String(req.body?.personnelIdentifier || ""), legalName: String(req.body?.legalName || ""),
    expiresAt: new Date(req.body?.expiresAt),
  }, commandActor);
  return res.status(201).json({ ...result, warning: "Deliver the one-time invitation token only through an approved secure government channel." });
}));
router.post("/officers/:officerId/identity-evidence", authenticate, asyncRoute(async (req, res) => {
  const result = await submitOfficerIdentityEvidence(req.params.officerId, req.user!.id, Array.isArray(req.body?.evidence) ? req.body.evidence : []);
  return res.status(200).json(result);
}));
router.post("/officers/:officerId/verify-identity", authenticate, asyncRoute(async (req, res) => {
  const commandActor = await actor(req, ["IDENTITY_VERIFIER", "NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN"]);
  const result = await verifyOfficerIdentity(req.params.officerId, commandActor, {
    method: req.body?.method, reference: String(req.body?.reference || ""),
    evidenceDigest: String(req.body?.evidenceDigest || ""), secondReviewerId: String(req.body?.secondReviewerId || ""),
  });
  return res.status(200).json(result);
}));
router.post("/officers/:officerId/appointments", authenticate, asyncRoute(async (req, res) => {
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN"]);
  const result = await submitAppointment({
    officerId: req.params.officerId, authorityId: String(req.body?.authorityId || ""),
    agencyId: String(req.body?.agencyId || ""), appointmentType: String(req.body?.appointmentType || ""),
    rankCode: String(req.body?.rankCode || ""), effectiveFrom: new Date(req.body?.effectiveFrom),
    effectiveTo: req.body?.effectiveTo ? new Date(req.body.effectiveTo) : undefined,
    evidenceDigest: String(req.body?.evidenceDigest || ""),
  }, commandActor);
  return res.status(201).json(result);
}));
router.post("/appointments/:appointmentId/approve", authenticate, asyncRoute(async (req, res) => {
  const commandActor = await actor(req, ["APPOINTMENT_APPROVER", "NATIONAL_COMMAND_ADMIN"]);
  return res.status(200).json(await approveAppointment(req.params.appointmentId, commandActor));
}));
router.post("/officers/:officerId/assignments", authenticate, asyncRoute(async (req, res) => {
  const unitId = String(req.body?.unitId || "");
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN", "STATION_COMMANDER"], unitId);
  const result = await submitAssignment({
    officerId: req.params.officerId, authorityId: String(req.body?.authorityId || ""),
    agencyId: String(req.body?.agencyId || ""), unitId,
    stationId: req.body?.stationId ? String(req.body.stationId) : undefined,
    assignmentType: String(req.body?.assignmentType || ""), appointmentId: String(req.body?.appointmentId || ""),
    effectiveFrom: new Date(req.body?.effectiveFrom), effectiveTo: req.body?.effectiveTo ? new Date(req.body.effectiveTo) : undefined,
    previousAssignmentId: req.body?.previousAssignmentId ? String(req.body.previousAssignmentId) : undefined,
    transferReasonDigest: req.body?.transferReasonDigest ? String(req.body.transferReasonDigest) : undefined,
  }, commandActor);
  return res.status(201).json(result);
}));
router.post("/assignments/:assignmentId/approve", authenticate, asyncRoute(async (req, res) => {
  const commandActor = await actor(req, ["ASSIGNMENT_APPROVER", "NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN"]);
  return res.status(200).json(await approveAssignment(req.params.assignmentId, commandActor));
}));
router.post("/supervisor-relationships", authenticate, asyncRoute(async (req, res) => {
  const unitId = String(req.body?.unitId || "");
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN", "STATION_COMMANDER"], unitId);
  const result = await createSupervisorRelationship({
    supervisorOfficerId: String(req.body?.supervisorOfficerId || ""),
    subordinateOfficerId: req.body?.subordinateOfficerId ? String(req.body.subordinateOfficerId) : undefined,
    unitId, relationshipType: String(req.body?.relationshipType || ""), effectiveFrom: new Date(req.body?.effectiveFrom),
  }, commandActor);
  return res.status(201).json(result);
}));
router.post("/supervisor-relationships/:relationshipId/approve", authenticate, asyncRoute(async (req, res) => {
  const commandActor = await actor(req, ["SUPERVISOR_RELATIONSHIP_APPROVER", "NATIONAL_COMMAND_ADMIN"]);
  return res.status(200).json(await approveSupervisorRelationship(req.params.relationshipId, commandActor));
}));

router.post("/officers/:officerId/role-grants", authenticate, asyncRoute(async (req, res) => {
  const scopeUnitIds = Array.isArray(req.body?.scopeUnitIds) ? req.body.scopeUnitIds.map(String) : [];
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN"], scopeUnitIds[0]);
  const grant = await submitOfficerRoleGrant({
    officerId: req.params.officerId, authorityId: String(req.body?.authorityId || ""),
    roleCode: String(req.body?.roleCode || ""), scopeUnitIds,
    effectiveFrom: new Date(req.body?.effectiveFrom),
    effectiveTo: req.body?.effectiveTo ? new Date(req.body.effectiveTo) : undefined,
  }, commandActor);
  return res.status(201).json(grant);
}));
router.post("/role-grants/:grantId/approve", authenticate, asyncRoute(async (req, res) => {
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN"]);
  return res.status(200).json(await approveOfficerRoleGrant(req.params.grantId, commandActor));
}));
router.post("/role-grants/:grantId/revoke", authenticate, asyncRoute(async (req, res) => {
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN"]);
  return res.status(200).json(await revokeOfficerRoleGrant(req.params.grantId, commandActor, String(req.body?.reasonDigest || "")));
}));

router.get("/officers/:officerId/command-chain", authenticate, asyncRoute(async (req, res) => {
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN", "STATION_COMMANDER", "SUPERVISOR"]);
  const chain = await getOfficerCommandChain(req.params.officerId);
  if (!commandActor.scopeUnitIds.includes(chain.unitId)) throw new Error("Officer is outside caller command scope");
  return res.status(200).json(chain);
}));
router.get("/officers", authenticate, asyncRoute(async (req, res) => {
  const unitId = String(req.query.unitId || "");
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN", "STATION_COMMANDER", "SUPERVISOR"], unitId);
  return res.status(200).json(await listScopedOfficers(commandActor, {
    unitId, status: typeof req.query.status === "string" ? req.query.status : undefined,
    page: Number(req.query.page || 1), pageSize: Number(req.query.pageSize || 25),
  }));
}));
router.post("/officers/:officerId/suspend", authenticate, asyncRoute(async (req, res) => {
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN"]);
  return res.status(200).json(await revokeOfficerAuthority(req.params.officerId, commandActor, String(req.body?.reasonDigest || ""), "SUSPENDED"));
}));
router.post("/officers/:officerId/revoke", authenticate, asyncRoute(async (req, res) => {
  const commandActor = await actor(req, ["NATIONAL_COMMAND_ADMIN"]);
  return res.status(200).json(await revokeOfficerAuthority(req.params.officerId, commandActor, String(req.body?.reasonDigest || ""), "REVOKED"));
}));


// Phase 4 operational endpoints remain explicitly gated. The current adoption
// service deliberately reports operationalAccessEnabled=false, so these routes
// are implemented but cannot be activated by an environment flag alone.
const requireOperationalRelease = async (_req: any, res: any, next: any) => {
  try {
    const adoption = await getAdoptionStatus();
    if (process.env.SIMTRACE_LAW_ENFORCEMENT_OPERATIONAL_RELEASE !== "true" || adoption.operationalAccessEnabled !== true) {
      return res.status(503).json({
        error: "LAW_ENFORCEMENT_OPERATIONAL_RELEASE_DISABLED",
        adoptionStatus: adoption.adoptionStatus || ADOPTION_STATUS,
        operationalAccessEnabled: false,
        message: "Phase 4 investigation operations remain disabled until formal government adoption and a separately verified operational release.",
      });
    }
    return next();
  } catch {
    return res.status(503).json({ error: "LAW_ENFORCEMENT_GOVERNANCE_UNAVAILABLE", operationalAccessEnabled: false });
  }
};

router.post("/devices/lookup", authenticate, requireOperationalRelease, asyncRoute(async (req, res) => {
  const officer = await actor(req, ["INVESTIGATING_OFFICER", "SUPERVISOR", "NATIONAL_COMMAND_ADMIN"]);
  const result = await lookupCanonicalDevice({
    identifier: String(req.body?.identifier || ""),
    identifierType: String(req.body?.identifierType || "IMEI") as "IMEI",
    purpose: String(req.body?.purpose || ""),
  }, officer);
  return res.status(200).json(result);
}));

router.post("/cases", authenticate, requireOperationalRelease, asyncRoute(async (req, res) => {
  const officer = await actor(req, ["INVESTIGATING_OFFICER", "SUPERVISOR", "NATIONAL_COMMAND_ADMIN"], String(req.body?.assignedUnitId || ""));
  const created = await createInvestigationCase({
    incidentId: String(req.body?.incidentId || ""), assignedUnitId: String(req.body?.assignedUnitId || ""),
    category: String(req.body?.category || "OTHER") as any, priority: String(req.body?.priority || "NORMAL") as any,
    purpose: String(req.body?.purpose || ""), summary: String(req.body?.summary || ""),
    idempotencyKey: String(req.headers["idempotency-key"] || req.body?.idempotencyKey || ""),
  }, officer);
  return res.status(201).json(created);
}));

router.get("/cases", authenticate, requireOperationalRelease, asyncRoute(async (req, res) => {
  const officer = await actor(req, ["INVESTIGATING_OFFICER", "SUPERVISOR", "NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN", "STATION_COMMANDER", "READ_ONLY_OVERSIGHT"]);
  return res.status(200).json(await listInvestigationCases(officer, {
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    limit: Number(req.query.limit || 25), before: typeof req.query.before === "string" ? req.query.before : undefined,
  }));
}));

router.get("/cases/:caseId", authenticate, requireOperationalRelease, asyncRoute(async (req, res) => {
  const officer = await actor(req, ["INVESTIGATING_OFFICER", "SUPERVISOR", "NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN", "STATION_COMMANDER", "READ_ONLY_OVERSIGHT"]);
  return res.status(200).json(await getInvestigationCase(req.params.caseId, officer));
}));

router.post("/cases/:caseId/assignments", authenticate, requireOperationalRelease, asyncRoute(async (req, res) => {
  const officer = await actor(req, ["SUPERVISOR", "STATION_COMMANDER", "COUNTY_ADMIN", "REGIONAL_ADMIN", "NATIONAL_COMMAND_ADMIN"]);
  const updated = await assignInvestigationCase({
    caseId: req.params.caseId, targetOfficerId: String(req.body?.targetOfficerId || ""),
    reason: String(req.body?.reason || ""), idempotencyKey: String(req.headers["idempotency-key"] || req.body?.idempotencyKey || ""),
    expectedVersion: Number(req.body?.expectedVersion),
  }, officer);
  return res.status(200).json(updated);
}));

router.post("/cases/:caseId/transitions", authenticate, requireOperationalRelease, asyncRoute(async (req, res) => {
  const officer = await actor(req, ["INVESTIGATING_OFFICER", "SUPERVISOR", "NATIONAL_COMMAND_ADMIN"]);
  const updated = await transitionInvestigationCase({
    caseId: req.params.caseId, toStatus: String(req.body?.toStatus || "") as any,
    reason: String(req.body?.reason || ""), idempotencyKey: String(req.headers["idempotency-key"] || req.body?.idempotencyKey || ""),
    expectedVersion: Number(req.body?.expectedVersion),
  }, officer);
  return res.status(200).json(updated);
}));

router.post("/cases/:caseId/notes", authenticate, requireOperationalRelease, asyncRoute(async (req, res) => {
  const officer = await actor(req, ["INVESTIGATING_OFFICER", "SUPERVISOR", "NATIONAL_COMMAND_ADMIN"]);
  const event = await addInvestigationNote({
    caseId: req.params.caseId, note: String(req.body?.note || ""),
    idempotencyKey: String(req.headers["idempotency-key"] || req.body?.idempotencyKey || ""),
  }, officer);
  return res.status(201).json(event);
}));

router.get("/cases/:caseId/chronology", authenticate, requireOperationalRelease, asyncRoute(async (req, res) => {
  const officer = await actor(req, ["INVESTIGATING_OFFICER", "SUPERVISOR", "NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN", "STATION_COMMANDER", "READ_ONLY_OVERSIGHT"]);
  return res.status(200).json(await getInvestigationChronology(req.params.caseId, officer, Number(req.query.limit || 50)));
}));

// Fail closed if a handler throws. Do not expose internal stack traces or sensitive data.
router.use((error: unknown, _req: any, res: any, _next: any) => safeError(res, error));
router.use((_req, res) => res.status(503).json({
  error: "LAW_ENFORCEMENT_NOT_ACTIVATED", adoptionStatus: ADOPTION_STATUS,
  operationalAccessEnabled: false,
  message: "Operational law-enforcement access is disabled pending formal government adoption and release.",
}));

export default router;
