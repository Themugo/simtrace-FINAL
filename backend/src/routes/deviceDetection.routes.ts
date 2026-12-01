/**
 * Canonical recovery-network API (mounted through routes/index.ts).
 *
 *   /api/recovery-network/*        owners (protection, overview, sightings), advertisers (beacon
 *                                  credentials) and scanners (registration, uploads, withdrawal)
 *   /api/admin/recovery-network/*  administrators and assigned reviewers
 *
 * Identity, ownership and integrity are resolved server-side. Advertiser and scanner calls are
 * ES256-signed installation requests with timestamp and nonce replay protection.
 */
import { Router, type RequestHandler, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { authenticate as defaultAuthenticate, type AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { requirePersistedAccount as defaultRequirePersisted } from "../middleware/persistedAccount.middleware.js";
import { AppError } from "../utils/AppError.js";
import type { NetworkActor, RecoveryNetworkDeps } from "../services/recoveryNetwork/context.js";
import { SIMTRACE_BEACON_SERVICE_UUID, BEACON_ALGORITHM } from "../services/recoveryNetwork/beaconProtocol.js";
import { enableRecoveryProtection, recoveryOverview, serializeProfile, withdrawRecoveryProtection } from "../services/recoveryProfile.service.js";
import { currentCredentialStatus, provisionBeaconCredential } from "../services/deviceBeacon.service.js";
import { adminSetScannerStatus, listMyScanners, registerScanner, renewScanner, serializeScanner, withdrawScanner } from "../services/detectionScanner.service.js";
import { verifyInstallationCall, verifyScannerCall, type SignedCall } from "../services/detectionSignature.service.js";
import { ingestObservationBatch } from "../services/deviceDetection.service.js";
import { listOwnerSightings, listReviewerSightings, setCaseLegalHold } from "../services/recoverySighting.service.js";

export interface RecoveryNetworkRouterOptions {
  deps: () => RecoveryNetworkDeps;
  authenticate?: RequestHandler;
  requirePersistedAccount?: RequestHandler;
  rateLimitPerMinute?: number;
}

type Req = AuthenticatedRequest & { rawBody?: Buffer };
const route = (handler: (req: Req, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next) => { void handler(req as Req, res).catch(next); };

const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
const uuid = z.string().regex(/^[0-9a-f-]{36}$/);

function actorOf(req: Req): NetworkActor {
  if (!req.user?.id) throw AppError.unauthorized();
  return { userId: req.user.id, role: String(req.user.role || "user").toLowerCase(), ipAddress: req.ip };
}

function signedCall(req: Req): SignedCall {
  return {
    method: req.method,
    path: req.originalUrl,
    body: req.rawBody,
    authenticatedUserId: req.user!.id,
    headers: {
      installationId: req.get("x-simtrace-installation") ?? undefined,
      keyId: req.get("x-simtrace-key-id") ?? undefined,
      timestamp: req.get("x-simtrace-timestamp") ?? undefined,
      nonce: req.get("x-simtrace-nonce") ?? undefined,
      signature: req.get("x-simtrace-signature") ?? undefined,
      appAssertion: req.get("x-simtrace-app-assertion") ?? undefined,
    },
  };
}

const protectionSchema = z.object({
  consent: z.literal(true),
  consentVersion: z.string().min(1).max(60),
  installationId: uuid,
  identifier: z.object({ type: z.enum(["imei1", "imei2"]), value: z.string().min(10).max(40) }).strict().optional(),
  notificationPreference: z.enum(["all_sightings", "corroborated_only"]).optional(),
}).strict();
const withdrawSchema = z.object({ reason: z.enum(["owner_withdrew_consent", "device_sold", "device_replaced", "privacy_preference"]).default("owner_withdrew_consent") }).strict();
const provisionSchema = z.object({ deviceId: objectId }).strict();
const scannerSchema = z.object({
  consent: z.literal(true),
  consentVersion: z.string().min(1).max(60),
  backgroundScanning: z.boolean(),
  backgroundCapability: z.enum(["supported", "restricted_by_platform", "unsupported", "unknown"]).default("unknown"),
}).strict();
const renewSchema = z.object({ consentVersion: z.string().min(1).max(60) }).strict();
const observationSchema = z.object({
  eventRef: z.string().max(100),
  token: z.string().max(40),
  observedAt: z.string().datetime(),
  latitude: z.number().finite().optional(),
  longitude: z.number().finite().optional(),
  horizontalAccuracyM: z.number().finite().optional(),
  rssiDbm: z.number().finite().optional(),
  locationIsMock: z.boolean().optional(),
}).strict();
const uploadSchema = z.object({ scannerId: uuid, observations: z.array(observationSchema).min(1).max(50) }).strict();
const reasonSchema = z.object({ reason: z.string().trim().min(5).max(500) }).strict();

export function createRecoveryNetworkRouters(options: RecoveryNetworkRouterOptions) {
  const authenticate = options.authenticate ?? defaultAuthenticate;
  const requirePersisted = options.requirePersistedAccount ?? defaultRequirePersisted;
  const limiter = rateLimit({ windowMs: 60_000, max: options.rateLimitPerMinute ?? 120, standardHeaders: true, legacyHeaders: false });
  const deps = options.deps;

  const network = Router();
  network.use(limiter, authenticate, requirePersisted);

  // ── Consent text (versioned; clients must echo the version they showed) ──
  network.get("/consent", route(async (_req, res) => {
    const config = deps().config;
    res.json({
      consentVersion: config.consentVersion,
      protection: [
        "Your device will advertise a rotating Bluetooth token that changes every 15 minutes and contains no IMEI, serial number, phone number, SIM or account identifier.",
        "Tokens can be resolved only while your device has an active lost or stolen report, and only to your recovery case.",
        "Locations come from participating phones near your device. They are approximate and are not proof of where the device is.",
        "You can withdraw at any time; the beacon stops resolving immediately.",
      ],
      scanning: [
        "Your phone listens for SIMTRACE recovery beacons and, when it hears one, uploads the token, time, signal strength and your phone's approximate location.",
        "SIMTRACE never tells you whether a detection matched a lost device, and owners never learn who you are or your exact position.",
        "Detections that do not match an active recovery case are discarded without location and deleted within 7 days.",
        "Background scanning depends on your operating system and battery settings and may be limited or unavailable. You can stop participating at any time.",
      ],
      beacon: { algorithm: BEACON_ALGORITHM, serviceUuid: SIMTRACE_BEACON_SERVICE_UUID, rotationPeriodSeconds: config.rotationPeriodSeconds },
    });
  }));

  // ── Owners ────────────────────────────────────────────────────────────────
  network.get("/devices", route(async (req, res) => {
    res.json({ devices: await recoveryOverview(deps(), actorOf(req)) });
  }));
  network.put("/devices/:deviceId/protection", route(async (req, res) => {
    const deviceId = objectId.parse(req.params.deviceId);
    const input = protectionSchema.parse(req.body);
    const profile = await enableRecoveryProtection(deps(), actorOf(req), { deviceId, ...input });
    res.json({ protection: serializeProfile(profile) });
  }));
  network.post("/devices/:deviceId/protection/withdraw", route(async (req, res) => {
    const deviceId = objectId.parse(req.params.deviceId);
    const input = withdrawSchema.parse(req.body ?? {});
    const profile = await withdrawRecoveryProtection(deps(), actorOf(req), deviceId, input.reason);
    res.json({ protection: serializeProfile(profile) });
  }));
  network.get("/cases/:caseId/sightings", route(async (req, res) => {
    res.json(await listOwnerSightings(deps(), actorOf(req), objectId.parse(req.params.caseId)));
  }));

  // ── Advertiser (the protected device's own bound installation) ───────────
  network.post("/beacon/credentials", route(async (req, res) => {
    const input = provisionSchema.parse(req.body);
    const installation = await verifyInstallationCall(deps(), signedCall(req), { sensitive: true });
    const issued = await provisionBeaconCredential(deps(), actorOf(req), installation, input.deviceId);
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(issued);
  }));
  network.post("/beacon/status", route(async (req, res) => {
    const input = provisionSchema.parse(req.body);
    const installation = await verifyInstallationCall(deps(), signedCall(req));
    res.json({ credential: await currentCredentialStatus(deps(), actorOf(req), installation, input.deviceId) });
  }));

  // ── Scanners ──────────────────────────────────────────────────────────────
  network.get("/scanners/mine", route(async (req, res) => {
    res.json({ scanners: await listMyScanners(deps(), actorOf(req)) });
  }));
  network.post("/scanners", route(async (req, res) => {
    const input = scannerSchema.parse(req.body);
    const installation = await verifyInstallationCall(deps(), signedCall(req), { sensitive: true });
    const { scanner, created } = await registerScanner(deps(), actorOf(req), installation, input);
    res.status(created ? 201 : 200).json({ scanner: serializeScanner(scanner), limits: { maxBatchSize: deps().config.maxBatchSize, hourlyObservations: deps().config.scannerHourlyLimit } });
  }));
  network.post("/scanners/:scannerId/renew", route(async (req, res) => {
    const input = renewSchema.parse(req.body);
    const installation = await verifyInstallationCall(deps(), signedCall(req), { sensitive: true });
    const scanner = await renewScanner(deps(), actorOf(req), installation, uuid.parse(req.params.scannerId), input.consentVersion);
    res.json({ scanner: serializeScanner(scanner) });
  }));
  // Withdrawal deliberately needs only the account session (the phone may be lost or reset).
  network.post("/scanners/:scannerId/withdraw", route(async (req, res) => {
    const scanner = await withdrawScanner(deps(), actorOf(req), uuid.parse(req.params.scannerId));
    res.json({ scanner: serializeScanner(scanner) });
  }));
  network.post("/observations", route(async (req, res) => {
    const input = uploadSchema.parse(req.body);
    const verified = await verifyScannerCall(deps(), signedCall(req), input.scannerId);
    const { results } = await ingestObservationBatch(deps(), verified, input.observations);
    res.status(202).json({ received: results.length, results });
  }));

  // ── Administration and review ────────────────────────────────────────────
  const admin = Router();
  admin.use(limiter, authenticate, requirePersisted);
  const requireAdmin: RequestHandler = (req, _res, next) => {
    const role = String((req as Req).user?.role || "").toLowerCase();
    if (role !== "admin" && role !== "super_admin") return next(AppError.forbidden("Platform administrator access is required."));
    next();
  };
  admin.get("/summary", requireAdmin, route(async (_req, res) => {
    const d = deps();
    const count = (collection: { countDocuments(filter: Record<string, unknown>): Promise<number> }, filter: Record<string, unknown>) => collection.countDocuments(filter);
    // Aggregates only: no identifiers, positions or participant identities.
    res.json({
      scanners: { active: await count(d.scanners, { status: "active" }), suspended: await count(d.scanners, { status: "suspended" }), revoked: await count(d.scanners, { status: "revoked" }), expired: await count(d.scanners, { status: "expired" }) },
      protectedDevices: await count(d.profiles, { status: "protected" }),
      activeBeaconCredentials: await count(d.credentials, { status: "active" }),
      observations: { pending: await count(d.observations, { processing: "pending" }), matched: await count(d.observations, { processing: "matched" }), unmatched: await count(d.observations, { processing: "unmatched" }), rejected: await count(d.observations, { processing: "rejected" }) },
      sightings: { candidate: await count(d.sightings, { state: "candidate" }), corroborated: await count(d.sightings, { state: "corroborated" }), onLegalHold: await count(d.sightings, { "legalHold.active": true }) },
      note: "Operational counts from this deployment's database only. They are not recovery outcomes.",
    });
  }));
  for (const action of ["suspend", "reinstate", "revoke"] as const) {
    admin.post(`/scanners/:scannerId/${action}`, requireAdmin, route(async (req, res) => {
      const input = reasonSchema.parse(req.body);
      res.json({ scanner: await adminSetScannerStatus(deps(), actorOf(req), uuid.parse(req.params.scannerId), action, input.reason) });
    }));
  }
  admin.get("/cases/:caseId/sightings", route(async (req, res) => {
    res.json(await listReviewerSightings(deps(), actorOf(req), objectId.parse(req.params.caseId)));
  }));
  admin.post("/cases/:caseId/legal-hold", requireAdmin, route(async (req, res) => {
    const input = reasonSchema.parse(req.body);
    res.json(await setCaseLegalHold(deps(), actorOf(req), objectId.parse(req.params.caseId), true, input.reason));
  }));
  admin.post("/cases/:caseId/legal-hold/release", requireAdmin, route(async (req, res) => {
    const input = reasonSchema.parse(req.body);
    res.json(await setCaseLegalHold(deps(), actorOf(req), objectId.parse(req.params.caseId), false, input.reason));
  }));

  return { network, admin };
}
