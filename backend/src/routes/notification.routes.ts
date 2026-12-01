import { Router, RequestHandler, Response, NextFunction } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { authenticate, AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { NotificationModel } from "../models/notification.model.js";
import { NotificationPreference } from "../models/notificationPreference.model.js";
import { NotificationOutbox } from "../models/notificationOutbox.model.js";
import { NotificationDelivery } from "../models/notificationDelivery.model.js";
import { PushDeviceToken } from "../models/pushDeviceToken.model.js";
import { AuditLog } from "../models/auditLog.model.js";
import { AppError } from "../utils/AppError.js";
const router = Router(); router.use(authenticate, requirePersistedAccount);
type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
const route = (fn: Handler): RequestHandler => (req, res, next) => { void fn(req as AuthenticatedRequest, res, next).catch(next); };
const userId = (req: AuthenticatedRequest) => { if (!req.user?.id || !Types.ObjectId.isValid(req.user.id)) throw AppError.unauthorized(); return req.user.id; };
const prefsSchema = z.object({
  channels: z.object({ sms: z.boolean(), email: z.boolean(), push: z.boolean(), inApp: z.boolean() }),
  alertTypes: z.object({ theft_report: z.boolean(), sim_swap: z.boolean(), location_jump: z.boolean(), fraud_pattern: z.boolean(), blacklist_ping: z.boolean(), recovery_update: z.boolean(), family_safety: z.boolean().default(true) }),
  quietHours: z.object({ enabled: z.boolean(), start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), timezone: z.string().min(1).max(80) }),
});
router.get("/alerts", route(async (req, res) => {
  const id = userId(req); const page = Math.max(1, Number(req.query.page) || 1); const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const filter: any = { userId: id }; if (req.query.unread === "true") filter.read = false;
  if (typeof req.query.type === "string" && req.query.type) filter.$or = [{ eventType: req.query.type }, { type: req.query.type }];
  const [items, total, unread] = await Promise.all([NotificationModel.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), NotificationModel.countDocuments(filter), NotificationModel.countDocuments({ userId: id, read: false })]);
  const alerts = items.map((item: any) => ({ ...item, type: item.eventType || item.type, narrative: item.message, ts: item.createdAt, imei: "", aiUrgency: item.priority }));
  res.json({ items, alerts, total, unread, page, limit, pages: Math.ceil(total / limit) });
}));
router.get("/alerts/unread-count", route(async (req, res) => { res.json({ count: await NotificationModel.countDocuments({ userId: userId(req), read: false }) }); }));
router.get("/alerts/:id", route(async (req, res) => {
  const id = userId(req); if (!Types.ObjectId.isValid(req.params.id)) throw AppError.notFound("Notification not found");
  const item = await NotificationModel.findOne({ _id: req.params.id, userId: id }).lean(); if (!item) throw AppError.notFound("Notification not found"); res.json(item);
}));
router.patch("/alerts/read-all", route(async (req, res) => { const id = userId(req); const result = await NotificationModel.updateMany({ userId: id, read: false }, { $set: { read: true } }); res.json({ updated: result.modifiedCount }); }));
router.patch("/alerts/:id/read", route(async (req, res) => { const id = userId(req); if (!Types.ObjectId.isValid(req.params.id)) throw AppError.notFound("Notification not found"); const item = await NotificationModel.findOneAndUpdate({ _id: req.params.id, userId: id }, { $set: { read: true } }, { new: true }); if (!item) throw AppError.notFound("Notification not found"); res.json(item); }));
router.post("/alerts/:id/acknowledge", route(async (req, res) => { const id = userId(req); if (!Types.ObjectId.isValid(req.params.id)) throw AppError.notFound("Notification not found"); const item = await NotificationModel.findOneAndUpdate({ _id: req.params.id, userId: id, requiresAcknowledgement: true }, { $set: { acknowledgedAt: new Date(), read: true } }, { new: true }); if (!item) throw AppError.notFound("Acknowledgement-eligible notification not found"); await AuditLog.create({ userId: id, action: "notification.acknowledged", resource: "notification", resourceId: String(item._id), ipAddress: req.ip }); res.json({ acknowledged: true, notificationId: String(item._id), acknowledgedAt: item.acknowledgedAt }); }));
router.get("/notification-preferences", route(async (req, res) => {
  const id = userId(req); const existing = await NotificationPreference.findOne({ userId: id }).lean();
  const defaults = { theft_report: true, sim_swap: true, location_jump: true, fraud_pattern: true, blacklist_ping: true, recovery_update: true, family_safety: true };
  res.json(existing ? { ...existing, alertTypes: { ...defaults, ...(existing as any).alertTypes } } : { userId: id, channels: { sms: false, email: true, push: false, inApp: true }, alertTypes: defaults, quietHours: { enabled: false, start: "22:00", end: "07:00", timezone: "Africa/Nairobi" } });
}));
router.put("/notification-preferences", route(async (req, res) => {
  const id = userId(req); const input = prefsSchema.parse(req.body);
  // Mandatory in-app delivery remains enabled; preferences cannot disable critical security/safety alerts.
  input.channels.inApp = true;
  const saved = await NotificationPreference.findOneAndUpdate({ userId: id }, { $set: { ...input, updatedAt: new Date() }, $setOnInsert: { userId: id } }, { upsert: true, new: true, runValidators: true });
  await AuditLog.create({ userId: id, action: "notification.preferences_updated", resource: "notification_preferences", resourceId: id, ipAddress: req.ip });
  res.json(saved);
}));
router.get("/push-tokens", route(async (req,res)=>{
  const id=userId(req);
  const tokens=await PushDeviceToken.find({userId:id,status:"active"}).select("platform projectId installationId status lastSeenAt createdAt").sort({lastSeenAt:-1}).lean();
  res.json({tokens});
}));
router.post("/push-tokens", route(async (req,res)=>{
  const id=userId(req);
  const input=z.object({
    token:z.string().regex(/^(Expo|Exponent)PushToken\[[^\]]+\]$/).max(300),
    platform:z.enum(["ios","android"]),
    projectId:z.string().uuid(),
    installationId:z.string().max(160).optional(),
  }).parse(req.body);
  const token=await PushDeviceToken.findOneAndUpdate(
    {token:input.token},
    {$set:{userId:id,platform:input.platform,projectId:input.projectId,installationId:input.installationId,status:"active",lastSeenAt:new Date()}},
    {upsert:true,new:true,setDefaultsOnInsert:true,runValidators:true},
  ).select("platform projectId installationId status lastSeenAt").lean();
  await AuditLog.create({userId:id,action:"push_token.registered",resource:"push_device_token",resourceId:String((token as any)?._id),ipAddress:req.ip});
  res.status(201).json({registered:true,token});
}));
router.post("/push-tokens/revoke", route(async (req,res)=>{
  const id=userId(req);
  const input=z.object({token:z.string().min(10).max(300)}).parse(req.body);
  const result=await PushDeviceToken.updateOne({userId:id,token:input.token,status:"active"},{$set:{status:"revoked",updatedAt:new Date()}});
  await AuditLog.create({userId:id,action:"push_token.revoked",resource:"push_device_token",metadata:{modifiedCount:result.modifiedCount},ipAddress:req.ip});
  res.json({revoked:result.modifiedCount>0});
}));

router.get("/admin/notification-operations", route(async (req, res) => {
  if (!req.user || !["admin", "super_admin"].includes(String(req.user.role).toLowerCase())) throw AppError.forbidden();
  const [outbox, deliveries, unreadCritical, deadLetterCount, deadLetterEvents, unconfiguredDeliveries] = await Promise.all([
    NotificationOutbox.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    NotificationDelivery.aggregate([{ $group: { _id: { channel: "$channel", status: "$status" }, count: { $sum: 1 } } }]),
    NotificationModel.countDocuments({ priority: "critical", read: false }),
    NotificationOutbox.countDocuments({ status: "dead_letter" }),
    NotificationOutbox.find({ status: "dead_letter" }).select("eventId eventType severity title attempts lastError createdAt").sort({ createdAt: -1 }).limit(50).lean(),
    NotificationDelivery.find({ status: "unconfigured" }).select("eventId channel updatedAt").sort({ updatedAt: -1 }).limit(50).lean(),
  ]);
  const unconfiguredEventIds = [...new Set(unconfiguredDeliveries.map((d: any) => d.eventId))];
  const unconfiguredEvents = unconfiguredEventIds.length ? await NotificationOutbox.find({ eventId: { $in: unconfiguredEventIds }, status: "processed" }).select("_id eventId eventType title createdAt").limit(50).lean() : [];
  res.json({ outbox, deliveries, unreadCritical, deadLetters: deadLetterCount, deadLetterEvents, unconfiguredDeliveries, unconfiguredEvents });
}));
router.post("/admin/notification-outbox/:id/replay", route(async (req, res) => {
  if (!req.user || !["admin", "super_admin"].includes(String(req.user.role).toLowerCase())) throw AppError.forbidden();
  if (!Types.ObjectId.isValid(req.params.id)) throw AppError.notFound("Outbox event not found");
  const event = await NotificationOutbox.findOneAndUpdate({ _id: req.params.id, status: { $in: ["dead_letter", "processed"] } }, { $set: { status: "pending", attempts: 0, nextAttemptAt: new Date() }, $unset: { lastError: 1, lockedAt: 1, lockToken: 1, processedAt: 1 } }, { new: true });
  if (!event) throw AppError.notFound("Replayable notification event not found");
  await NotificationDelivery.updateMany({ eventId: event.eventId, status: "unconfigured" }, { $set: { status: "pending", updatedAt: new Date() }, $unset: { lastError: 1 } });
  await AuditLog.create({ userId: req.user.id, action: "notification.outbox_replayed", resource: "notification_outbox", resourceId: String(event._id), metadata: { eventId: event.eventId }, ipAddress: req.ip });
  res.json({ replayed: true, eventId: event.eventId });
}));
export default router;
