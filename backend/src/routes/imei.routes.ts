import { Router, RequestHandler, Response, NextFunction } from "express";
import { z } from "zod";
import { authenticate, AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { Device, type DeviceStatus } from "../models/device.model.js";
import { AuditLog } from "../models/auditLog.model.js";
import { DeviceVerificationPolicy, DeviceVerificationUsage } from "../models/deviceVerificationUsage.model.js";
import { hashDeviceIdentifier, isValidDeviceIdentifier, maskDeviceIdentifier, normalizeDeviceIdentifier } from "../services/deviceIdentifier.service.js";
import { AppError } from "../utils/AppError.js";

const router = Router();
router.use(authenticate, requirePersistedAccount);
type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
const route = (fn: Handler): RequestHandler => (req, res, next) => { void fn(req as AuthenticatedRequest, res, next).catch(next); };
const actor = (req: AuthenticatedRequest) => { if (!req.user?.id) throw AppError.unauthorized(); return req.user.id; };
const DEFAULT_DAILY_LIMIT = 5;
const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);

async function policyLimit() {
  const policy: any = await DeviceVerificationPolicy.findById("personal-imei-check-policy").lean();
  return Number(policy?.dailyLimit || DEFAULT_DAILY_LIMIT);
}

export async function consumePersonalImeiUsage(userId: string, limit: number) {
  const day = dayKey();
  try {
    await DeviceVerificationUsage.updateOne({ userId, day }, { $setOnInsert: { userId, day, used: 0 } }, { upsert: true });
  } catch (error: any) {
    if (error?.code !== 11000) throw error;
  }
  const usage: any = await DeviceVerificationUsage.findOneAndUpdate(
    { userId, day, used: { $lt: limit } },
    { $inc: { used: 1 }, $set: { updatedAt: new Date() } },
    { new: true },
  ).lean();
  if (!usage) throw new AppError(`You have reached today's IMEI verification limit (${limit}). Try again after the daily reset or contact SIMTRACE support.`, 429, "IMEI_DAILY_LIMIT_REACHED");
  return { used: usage.used, remaining: Math.max(0, limit - usage.used), limit, resetsAt: `${day}T23:59:59.999Z` };
}

router.get("/policy", route(async (req, res) => {
  const userId = actor(req);
  const limit = await policyLimit();
  const usage: any = await DeviceVerificationUsage.findOne({ userId, day: dayKey() }).lean();
  const used = Number(usage?.used || 0);
  res.json({ dailyLimit: limit, used, remaining: Math.max(0, limit - used), resetsAt: `${dayKey()}T23:59:59.999Z` });
}));

router.put("/policy", route(async (req, res) => {
  const userId = actor(req);
  if (!req.user || !["admin", "super_admin"].includes(String(req.user.role).toLowerCase())) throw AppError.forbidden("Administrator permission required to change IMEI verification limits");
  const input = z.object({ dailyLimit: z.number().int().min(1).max(100) }).parse(req.body);
  const policy = await DeviceVerificationPolicy.findByIdAndUpdate(
    "personal-imei-check-policy",
    { $set: { dailyLimit: input.dailyLimit, updatedBy: userId, updatedAt: new Date() } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  await AuditLog.create({ userId, action: "PERSONAL_IMEI_POLICY_UPDATED", resource: "device_verification_policy", resourceId: "personal-imei-check-policy", ipAddress: req.ip, deviceInfo: req.get("user-agent")?.slice(0, 250), metadata: { dailyLimit: input.dailyLimit } });
  res.json({ dailyLimit: policy.dailyLimit, updatedAt: policy.updatedAt });
}));

router.patch("/:imei/status", route(async (req, res) => {
  const userId = actor(req);
  if (!req.user || !["admin", "super_admin"].includes(String(req.user.role).toLowerCase())) throw AppError.forbidden("Administrator permission required to change device status");
  const imei = normalizeDeviceIdentifier(String(req.params.imei || ""));
  if (!isValidDeviceIdentifier(imei)) throw AppError.badRequest("Enter a valid 15–17 digit IMEI");
  const input = z.object({ status: z.enum(["pending_registration", "pending_verification", "active", "suspended", "stolen", "lost", "recovery_in_progress", "recovered", "blacklisted", "inactive", "ownership_transfer_pending", "transferred", "removed", "revoked"]) }).parse(req.body);
  const imeiHash = hashDeviceIdentifier(imei);
  const device: any = await Device.findOneAndUpdate({ $or: [{ imeiHash }, { imei }] }, { $set: { status: input.status as DeviceStatus, updatedAt: new Date() } }, { new: true }).select("make model status ownershipVerificationStatus").lean();
  if (!device) throw AppError.notFound("Device record not found");
  await AuditLog.create({ userId, action: "DEVICE_STATUS_CHANGED", resource: "device", resourceId: hashDeviceIdentifier(imei), ipAddress: req.ip, deviceInfo: req.get("user-agent")?.slice(0, 250), metadata: { status: input.status } });
  res.json({ updated: true, status: device.status });
}));

router.get("/:imei", route(async (req, res) => {
  const userId = actor(req);
  const imei = normalizeDeviceIdentifier(String(req.params.imei || ""));
  if (!isValidDeviceIdentifier(imei)) throw AppError.badRequest("Enter a valid 15–17 digit IMEI");
  const imeiHash = hashDeviceIdentifier(imei);
  const limit = await policyLimit();
  const quota = await consumePersonalImeiUsage(userId, limit);
  const device: any = await Device.findOne({ $or: [{ imeiHash }, { imei }] }).select("make model status ownershipVerificationStatus").lean();
  if (!device) {
    await AuditLog.create({ userId, action: "PERSONAL_IMEI_CHECK", resource: "device_identifier", resourceId: imeiHash, ipAddress: req.ip, deviceInfo: req.get("user-agent")?.slice(0, 250), metadata: { result: "not_found", quotaUsed: quota.used } });
    res.json({ found: false, imei: maskDeviceIdentifier(imei), status: "unknown", stolen: false, source: "SIMTRACE internal device records", checkedAt: new Date().toISOString(), quota });
    return;
  }
  const rawStatus = String(device.status || "unknown").toLowerCase();
  const status = ["stolen", "blacklisted", "lost", "recovery_in_progress", "recovered"].includes(rawStatus)
    ? rawStatus
    : rawStatus === "active" && device.ownershipVerificationStatus === "verified" ? "active" : "unknown";
  const stolen = status === "stolen" || status === "blacklisted";
  const riskScore = status === "stolen" ? 100 : status === "blacklisted" ? 90 : status === "lost" || status === "recovery_in_progress" ? 70 : undefined;
  await AuditLog.create({ userId, action: "PERSONAL_IMEI_CHECK", resource: "device_identifier", resourceId: imeiHash, ipAddress: req.ip, deviceInfo: req.get("user-agent")?.slice(0, 250), metadata: { result: status, quotaUsed: quota.used } });
  res.json({
    found: true,
    imei: maskDeviceIdentifier(imei),
    make: device.make,
    model: device.model,
    status,
    stolen,
    ...(riskScore === undefined ? {} : { riskScore }),
    ownershipVerified: device.ownershipVerificationStatus === "verified",
    source: "SIMTRACE internal device records",
    checkedAt: new Date().toISOString(),
    quota,
  });
}));

export default router;
