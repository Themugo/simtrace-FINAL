/**
 * Device enrollment & identity assurance API.
 *
 *   /api/enrollment/*        consumer enrollment, installation identity, capabilities, security events
 *   /api/enterprise/*        organisation-managed device enrollment and administration
 *   /api/admin/enrollment/*  platform oversight (aggregates; no raw identifiers)
 *
 * Every route resolves identity, ownership and tenancy from authenticated server-side
 * context. User ids, tenant ids, ownership and enrollment levels supplied by clients are
 * never trusted.
 */
import { Router, type RequestHandler, type Response } from "express";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { authenticate as defaultAuthenticate, authorizeRoles, type AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { requirePersistedAccount as defaultRequirePersisted } from "../middleware/persistedAccount.middleware.js";
import { AppError } from "../utils/AppError.js";
import { isPlatformAdmin, verifyLedger, type Actor, type EnrollmentDeps } from "../services/enrollment/context.js";
import {
  assertInstallationUnrestricted, beginInstallation, completeStepUp, getOwnedInstallation, issueChallenge, registerInstallationKey,
  revokeInstallation, rotateInstallationKey, serializeInstallation, verifySignedRequest,
} from "../services/enrollment/installations.js";
import {
  captureIdentifier, completeEnrollment, enrollmentStatus, linkExistingDevice, reportCapabilities, requestAttestationChallenge, startConsumerEnrollment,
  submitAttestation, withdrawCapabilityConsent,
} from "../services/enrollment/enrollment.service.js";
import {
  acceptAssignment, addPolicyException, computeCompliance, enrollManagedDevice, ingestSignedManagementEvidence, organizationDashboard,
  recordAdministratorDeclaration, reassignDevice, requireOrganizationAdmin, transitionAssignment, upsertPolicy, ORG_ADMIN_ROLES, ORG_DEVICE_PERMISSION,
} from "../services/enrollment/enterprise.js";
import { resolveRiskEvent } from "../services/enrollment/risk.js";
import { CAPABILITIES, type InstallationDoc } from "../services/enrollment/types.js";

export interface EnrollmentRouterOptions {
  deps: () => EnrollmentDeps;
  authenticate?: RequestHandler;
  requirePersistedAccount?: RequestHandler;
  rateLimitPerMinute?: number;
}

type EnrollmentRequest = AuthenticatedRequest & { installation?: InstallationDoc; rawBody?: Buffer };
type Handler = (req: EnrollmentRequest, res: Response) => Promise<void>;

const MAX_BODY_BYTES = 32 * 1024;

function route(handler: Handler): RequestHandler {
  return (req, res, next) => { void handler(req as EnrollmentRequest, res).catch(next); };
}

function actorOf(req: EnrollmentRequest): Actor {
  if (!req.user?.id) throw AppError.unauthorized();
  let sessionIssuedAt: Date | undefined;
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const decoded = token ? jwt.decode(token) : null; // signature already verified by authenticate
  if (decoded && typeof decoded === "object" && typeof decoded.iat === "number") sessionIssuedAt = new Date(decoded.iat * 1000);
  return { userId: req.user.id, role: req.user.role, ipAddress: req.ip, userAgent: req.get("user-agent") ?? undefined, sessionIssuedAt };
}

const limitBody: RequestHandler = (req, _res, next) => {
  const length = (req as EnrollmentRequest).rawBody?.length ?? Number(req.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return next(new AppError("Request body too large", 413, "PAYLOAD_TOO_LARGE"));
  next();
};

function signedInstallation(deps: () => EnrollmentDeps, options: { sensitive?: boolean } = {}): RequestHandler {
  return (req, _res, next) => {
    const request = req as EnrollmentRequest;
    void verifySignedRequest(deps(), {
      method: req.method,
      path: req.originalUrl,
      body: request.rawBody,
      authenticatedUserId: request.user!.id,
      headers: {
        installationId: req.get("x-simtrace-installation") ?? undefined,
        keyId: req.get("x-simtrace-key-id") ?? undefined,
        timestamp: req.get("x-simtrace-timestamp") ?? undefined,
        nonce: req.get("x-simtrace-nonce") ?? undefined,
        signature: req.get("x-simtrace-signature") ?? undefined,
        appAssertion: req.get("x-simtrace-app-assertion") ?? undefined,
      },
    }).then((installation) => {
      if (options.sensitive) assertInstallationUnrestricted(installation);
      request.installation = installation;
      next();
    }).catch(next);
  };
}

function sameInstallation(req: EnrollmentRequest): InstallationDoc {
  const installation = req.installation!;
  if (req.params.id && req.params.id !== installation._id) throw AppError.badRequest("The signed installation does not match the requested installation.");
  return installation;
}

// ── Schemas ─────────────────────────────────────────────────────────────────
const version = z.string().trim().regex(/^[0-9A-Za-z.+_-]{1,40}$/);
const beginSchema = z.object({
  platform: z.enum(["android", "ios", "web"]),
  appVersion: version,
  osVersion: version.optional(),
  manufacturer: z.string().trim().max(80).optional(),
  model: z.string().trim().max(120).optional(),
}).strict();
const keySchema = z.object({
  publicKey: z.string().min(40).max(400),
  storageClaim: z.enum(["android_strongbox", "android_tee_keystore", "ios_secure_enclave", "web_crypto_non_extractable", "unknown"]),
  challenge: z.string().min(20).max(128),
  proofSignature: z.string().min(40).max(200),
}).strict();
const challengeSchema = z.object({ purpose: z.enum(["attestation", "key_rotation", "step_up"]) }).strict();
const rotateSchema = z.object({
  newPublicKey: z.string().min(40).max(400),
  storageClaim: z.enum(["android_strongbox", "android_tee_keystore", "ios_secure_enclave", "web_crypto_non_extractable", "unknown"]),
  challenge: z.string().min(20).max(128),
  proofSignature: z.string().min(40).max(200),
}).strict();
const emptySchema = z.object({}).strict();
const proofSchema = z.object({ challenge: z.string().min(20).max(128), proofSignature: z.string().min(40).max(200) }).strict();
const revokeSchema = z.object({ reason: z.enum(["lost_device", "device_replaced", "suspected_compromise", "user_request", "administrative"]) }).strict();
const identifierSchema = z.object({
  identifierType: z.enum(["imei1", "imei2", "serial_number"]),
  value: z.string().trim().min(4).max(64),
  captureMethod: z.enum(["manual_entry", "camera_barcode", "os_api_reported"]),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,80}$/),
  make: z.string().trim().max(100).optional(),
  model: z.string().trim().max(120).optional(),
  deviceName: z.string().trim().max(120).optional(),
}).strict();
const attestationSchema = z.object({
  challenge: z.string().min(20).max(128),
  integrityToken: z.string().min(20).max(16384).optional(),
  appAttestKeyId: z.string().min(40).max(64).optional(),
  attestationObject: z.string().min(20).max(22000).optional(),
}).strict();
const capabilitiesSchema = z.object({
  items: z.array(z.object({
    capability: z.enum(CAPABILITIES),
    platformSupport: z.enum(["supported", "unsupported", "restricted_by_platform"]),
    permissionState: z.enum(["not_requested", "granted", "denied", "revoked", "restricted", "temporarily_unavailable"]),
    consentState: z.enum(["not_asked", "given", "withdrawn"]).optional(),
    lastUsedAt: z.coerce.date().optional(),
    availabilityReason: z.string().max(200).optional(),
  }).strict()).min(1).max(CAPABILITIES.length),
}).strict();
const resolveSchema = z.object({
  resolution: z.enum(["acknowledged", "resolved_benign", "resolved_confirmed", "dismissed"]),
  note: z.string().trim().min(3).max(1000),
}).strict();
const channels = z.enum([
  "android_enterprise_fully_managed", "android_enterprise_work_profile", "android_enterprise_corporate_work_profile",
  "apple_ade_supervised", "apple_mdm_device_enrollment", "apple_mdm_user_enrollment",
]);
const policySchema = z.object({
  minAppVersion: version.optional(),
  minOsVersion: z.object({ android: version.optional(), ios: version.optional() }).strict().optional(),
  requireIntegrity: z.boolean(),
  allowedChannels: z.array(channels).min(1).max(6),
}).strict();
const exceptionSchema = z.object({ deviceId: z.string().min(6).max(64), rule: z.string().regex(/^[a-z_]{3,40}$/), reason: z.string().trim().min(10).max(500), expiresAt: z.coerce.date() }).strict();
const objectIdish = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/);
const enrollDeviceSchema = z.object({
  imei: z.string().trim().min(15).max(22),
  ownershipDeclaration: z.enum(["organization_owned", "employee_owned", "third_party_leased"]),
  managementChannel: channels,
  assignedUserId: objectIdish.optional(),
  make: z.string().trim().max(100).optional(),
  model: z.string().trim().max(120).optional(),
  deviceName: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,80}$/),
}).strict();
const lifecycleSchema = z.object({ action: z.enum(["return", "mark_lost", "mark_stolen", "mark_found", "decommission", "revoke_management"]), note: z.string().trim().max(500).optional() }).strict();
const reassignSchema = z.object({ toUserId: objectIdish, note: z.string().trim().max(500).optional() }).strict();
const declarationSchema = z.object({ managed: z.boolean(), complianceState: z.enum(["compliant", "non_compliant", "unknown"]) }).strict();

// ── Router factory ──────────────────────────────────────────────────────────

export function createEnrollmentRouters(options: EnrollmentRouterOptions) {
  const deps = options.deps;
  const authenticate = options.authenticate ?? defaultAuthenticate;
  const requirePersisted = options.requirePersistedAccount ?? defaultRequirePersisted;
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: options.rateLimitPerMinute ?? 60,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => (req as AuthenticatedRequest).user?.id ?? req.ip ?? "anonymous",
    message: { success: false, error: "Too many enrollment requests. Slow down and retry shortly.", code: "RATE_LIMITED" },
  });
  const signed = signedInstallation(deps);
  const signedSensitive = signedInstallation(deps, { sensitive: true });

  // ── Consumer / installation ───────────────────────────────────────────────
  const enrollment = Router();
  enrollment.use(authenticate, requirePersisted, limiter, limitBody);

  enrollment.post("/installations", route(async (req, res) => {
    res.status(201).json(await beginInstallation(deps(), actorOf(req), beginSchema.parse(req.body)));
  }));
  enrollment.post("/installations/:id/key", route(async (req, res) => {
    const input = keySchema.parse(req.body);
    res.status(201).json(await registerInstallationKey(deps(), actorOf(req), { installationId: req.params.id, ...input }));
  }));
  enrollment.get("/installations", route(async (req, res) => {
    const actor = actorOf(req);
    const installations = await deps().installations.find({ userId: actor.userId }, { sort: { createdAt: -1 }, limit: 50 });
    res.json(installations.map(serializeInstallation));
  }));
  enrollment.get("/installations/:id", route(async (req, res) => {
    const actor = actorOf(req);
    await getOwnedInstallation(deps(), actor, req.params.id);
    res.json(await enrollmentStatus(deps(), actor, req.params.id));
  }));
  enrollment.post("/installations/:id/challenges", signed, route(async (req, res) => {
    const installation = sameInstallation(req);
    const { purpose } = challengeSchema.parse(req.body);
    const actor = actorOf(req);
    if (purpose === "attestation") res.status(201).json(await requestAttestationChallenge(deps(), actor, installation));
    else res.status(201).json(await issueChallenge(deps(), { userId: actor.userId, installationId: installation._id, purpose }));
  }));
  enrollment.post("/installations/:id/rotate-key", signedSensitive, route(async (req, res) => {
    res.json(await rotateInstallationKey(deps(), actorOf(req), sameInstallation(req), rotateSchema.parse(req.body)));
  }));
  enrollment.post("/installations/:id/step-up", signed, route(async (req, res) => {
    res.json(await completeStepUp(deps(), actorOf(req), sameInstallation(req), proofSchema.parse(req.body)));
  }));
  // Revocation is the safe direction and must work when the device is lost: account session suffices.
  enrollment.post("/installations/:id/revoke", route(async (req, res) => {
    res.json(await revokeInstallation(deps(), actorOf(req), req.params.id, revokeSchema.parse(req.body).reason));
  }));
  enrollment.get("/installations/:id/ledger/verify", route(async (req, res) => {
    const actor = actorOf(req);
    await getOwnedInstallation(deps(), actor, req.params.id);
    res.json(await verifyLedger(deps(), req.params.id));
  }));

  enrollment.post("/consumer/start", signed, route(async (req, res) => {
    emptySchema.parse(req.body ?? {});
    const actor = actorOf(req);
    await startConsumerEnrollment(deps(), actor, req.installation!);
    res.status(201).json(await enrollmentStatus(deps(), actor, req.installation!._id));
  }));
  enrollment.post("/consumer/link-device", signedSensitive, route(async (req, res) => {
    const { deviceId } = z.object({ deviceId: z.string().regex(/^[a-f0-9]{24}$/) }).strict().parse(req.body);
    const actor = actorOf(req);
    await linkExistingDevice(deps(), actor, req.installation!, deviceId);
    res.json(await enrollmentStatus(deps(), actor, req.installation!._id));
  }));
  enrollment.post("/consumer/identifiers", signedSensitive, route(async (req, res) => {
    res.status(201).json(await captureIdentifier(deps(), actorOf(req), req.installation!, identifierSchema.parse(req.body)));
  }));
  enrollment.post("/consumer/attestation", signed, route(async (req, res) => {
    const body = attestationSchema.parse(req.body);
    // Any client-supplied verdict/boolean is rejected by .strict(); only opaque evidence is accepted.
    res.json(await submitAttestation(deps(), actorOf(req), req.installation!, body));
  }));
  enrollment.put("/consumer/capabilities", signed, route(async (req, res) => {
    res.json(await reportCapabilities(deps(), actorOf(req), req.installation!, capabilitiesSchema.parse(req.body).items));
  }));
  enrollment.post("/capabilities/:capability/withdraw", route(async (req, res) => {
    const capability = z.enum(CAPABILITIES).parse(req.params.capability);
    const { installationId } = z.object({ installationId: z.string().uuid() }).strict().parse(req.body);
    res.json(await withdrawCapabilityConsent(deps(), actorOf(req), installationId, capability));
  }));
  enrollment.post("/consumer/complete", signedSensitive, route(async (req, res) => {
    emptySchema.parse(req.body ?? {}); // levels and identities are never accepted from clients
    res.json(await completeEnrollment(deps(), actorOf(req), req.installation!));
  }));
  enrollment.post("/enterprise/assignments/:assignmentId/accept", signedSensitive, route(async (req, res) => {
    emptySchema.parse(req.body ?? {});
    const actor = actorOf(req);
    await acceptAssignment(deps(), actor, req.installation!, req.params.assignmentId);
    res.json(await enrollmentStatus(deps(), actor, req.installation!._id));
  }));
  enrollment.get("/security/events", route(async (req, res) => {
    const actor = actorOf(req);
    const events = await deps().riskEvents.find({ userId: actor.userId }, { sort: { occurredAt: -1 }, limit: 100 });
    res.json(events.map(({ dedupeKey: _d, auditRef: _a, ...event }) => event));
  }));
  enrollment.post("/security/events/:id/acknowledge", route(async (req, res) => {
    const actor = actorOf(req);
    const note = z.object({ note: z.string().trim().min(3).max(1000) }).strict().parse(req.body).note;
    res.json(await resolveRiskEvent(deps(), actor, { eventId: req.params.id, resolution: "acknowledged", note, scopeUserId: actor.userId }));
  }));
  enrollment.get("/devices/:deviceId/security", route(async (req, res) => {
    const actor = actorOf(req);
    const device = await deps().devices.getById(req.params.deviceId);
    if (!device || (device.ownerId !== actor.userId && !isPlatformAdmin(actor))) throw AppError.notFound("Device not found");
    const installations = await deps().installations.find({ deviceId: device.id, userId: actor.userId }, { sort: { createdAt: -1 } });
    res.json({
      device,
      installations: await Promise.all(installations.map((installation) => enrollmentStatus(deps(), actor, installation._id))),
    });
  }));

  // ── Enterprise ────────────────────────────────────────────────────────────
  const enterprise = Router();
  // Management evidence webhook: authenticated by provider HMAC signature, not a user session.
  enterprise.post("/management-evidence/:providerId", limitBody, route(async (req, res) => {
    const providerId = z.string().regex(/^[a-z0-9_-]{2,40}$/).parse(req.params.providerId);
    res.status(202).json(await ingestSignedManagementEvidence(deps(), {
      providerId, timestamp: req.get("x-simtrace-mdm-timestamp") ?? undefined, signature: req.get("x-simtrace-mdm-signature") ?? undefined, rawBody: req.rawBody,
    }));
  }));
  enterprise.get("/organizations", authenticate, requirePersisted, limiter, route(async (req, res) => {
    const actor = actorOf(req);
    const memberships = await deps().organizations.listMemberships(actor.userId);
    const organizations = await Promise.all(memberships.map(async (membership) => {
      const organization = await deps().organizations.getOrganization(membership.organizationId);
      return organization ? { id: organization.id, name: organization.name, verified: organization.verified, active: organization.active, role: membership.role,
        canManageDevices: ORG_ADMIN_ROLES.includes(membership.role) || membership.permissions.includes(ORG_DEVICE_PERMISSION) } : null;
    }));
    res.json(organizations.filter(Boolean));
  }));
  enterprise.use("/organizations/:organizationId", authenticate, requirePersisted, limiter, limitBody);
  enterprise.get("/organizations/:organizationId/devices", route(async (req, res) => {
    res.json(await organizationDashboard(deps(), actorOf(req), req.params.organizationId));
  }));
  enterprise.put("/organizations/:organizationId/policy", route(async (req, res) => {
    res.json(await upsertPolicy(deps(), actorOf(req), req.params.organizationId, policySchema.parse(req.body)));
  }));
  enterprise.post("/organizations/:organizationId/policy/exceptions", route(async (req, res) => {
    res.status(201).json(await addPolicyException(deps(), actorOf(req), req.params.organizationId, exceptionSchema.parse(req.body)));
  }));
  enterprise.post("/organizations/:organizationId/devices", route(async (req, res) => {
    res.status(201).json(await enrollManagedDevice(deps(), actorOf(req), req.params.organizationId, enrollDeviceSchema.parse(req.body)));
  }));
  enterprise.post("/organizations/:organizationId/assignments/:assignmentId/reassign", route(async (req, res) => {
    res.json(await reassignDevice(deps(), actorOf(req), req.params.organizationId, req.params.assignmentId, reassignSchema.parse(req.body)));
  }));
  enterprise.post("/organizations/:organizationId/assignments/:assignmentId/lifecycle", route(async (req, res) => {
    const { action, note } = lifecycleSchema.parse(req.body);
    res.json(await transitionAssignment(deps(), actorOf(req), req.params.organizationId, req.params.assignmentId, action, note));
  }));
  enterprise.post("/organizations/:organizationId/assignments/:assignmentId/declaration", route(async (req, res) => {
    res.status(201).json(await recordAdministratorDeclaration(deps(), actorOf(req), req.params.organizationId, req.params.assignmentId, declarationSchema.parse(req.body)));
  }));
  enterprise.get("/organizations/:organizationId/assignments/:assignmentId/compliance", route(async (req, res) => {
    const actor = actorOf(req);
    await requireOrganizationAdmin(deps(), actor, req.params.organizationId);
    const assignment = await deps().assignments.findOne({ _id: req.params.assignmentId, organizationId: req.params.organizationId });
    if (!assignment) throw AppError.notFound("Managed device not found");
    res.json(await computeCompliance(deps(), assignment));
  }));
  enterprise.post("/organizations/:organizationId/security-events/:eventId/resolve", route(async (req, res) => {
    const actor = actorOf(req);
    await requireOrganizationAdmin(deps(), actor, req.params.organizationId);
    res.json(await resolveRiskEvent(deps(), actor, { eventId: req.params.eventId, ...resolveSchema.parse(req.body), scopeOrganizationId: req.params.organizationId }));
  }));

  // ── Platform oversight (Super Admin / Admin) ──────────────────────────────
  const admin = Router();
  admin.use(authenticate, requirePersisted, authorizeRoles("admin", "super_admin"), limiter, limitBody);
  admin.get("/overview", route(async (_req, res) => {
    const d = deps();
    const levels = Object.fromEntries(await Promise.all(["L0", "L1", "L2", "L3", "L4"].map(async (level) => [level, await d.enrollments.countDocuments({ level, status: { $ne: "revoked" } })])));
    const tracks = Object.fromEntries(await Promise.all(["consumer", "enterprise"].map(async (track) => [track, await d.enrollments.countDocuments({ track, status: { $ne: "revoked" } })])));
    const platforms = Object.fromEntries(await Promise.all(["android", "ios", "web"].map(async (platform) => [platform, await d.installations.countDocuments({ platform, status: "active" })])));
    const openEvents = Object.fromEntries(await Promise.all(["informational", "low", "medium", "high", "critical"].map(async (category) => [category, await d.riskEvents.countDocuments({ category, resolutionState: { $in: ["open", "acknowledged"] } })])));
    res.json({
      levels, tracks, activeInstallationsByPlatform: platforms, openSecurityEventsByCategory: openEvents,
      integrations: {
        googlePlayIntegrity: d.playIntegrity.configured ? "configured_not_certified" : "awaiting_credentials",
        appleAppAttest: d.appAttest.configured ? "configured_not_certified" : "awaiting_credentials",
        enterpriseManagementProviders: Object.keys(d.config.managementWebhookSecrets).length ? Object.keys(d.config.managementWebhookSecrets).map((id) => ({ id, status: "configured_not_certified" })) : "not_configured",
        authoritativeImeiVerification: d.config.imeiProvider.configured ? "configured_not_certified" : "not_configured",
      },
      privacy: "Aggregates only. Raw identifiers are never returned by oversight endpoints.",
    });
  }));
  admin.get("/security-events", route(async (req, res) => {
    const category = z.enum(["informational", "low", "medium", "high", "critical"]).optional().parse(req.query.category);
    const state = z.enum(["open", "acknowledged", "resolved_benign", "resolved_confirmed", "dismissed"]).optional().parse(req.query.state);
    const filter: Record<string, unknown> = {};
    if (category) filter.category = category;
    if (state) filter.resolutionState = state;
    const events = await deps().riskEvents.find(filter, { sort: { occurredAt: -1 }, limit: 200 });
    res.json(events.map(({ dedupeKey: _d, ...event }) => event));
  }));
  admin.post("/security-events/:eventId/resolve", route(async (req, res) => {
    res.json(await resolveRiskEvent(deps(), actorOf(req), { eventId: req.params.eventId, ...resolveSchema.parse(req.body) }));
  }));
  admin.post("/installations/:id/revoke", route(async (req, res) => {
    res.json(await revokeInstallation(deps(), actorOf(req), req.params.id, "administrative"));
  }));

  return { enrollment, enterprise, admin };
}
