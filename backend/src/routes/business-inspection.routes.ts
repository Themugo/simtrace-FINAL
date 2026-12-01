import { Router, RequestHandler, Response, NextFunction } from "express";
import mongoose from "mongoose";
import { randomBytes, createHash } from "node:crypto";
import { Types } from "mongoose";
import { z } from "zod";
import { authenticate, type AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { InstitutionalPartner, InstitutionalMember } from "../models/institutional.model.js";
import { Device } from "../models/device.model.js";
import { LostDeviceReport } from "../models/lostDeviceReport.model.js";
import { AuditLog } from "../models/auditLog.model.js";
import { BusinessInspection, BusinessInspectionUsage, BusinessInspectionCase, BusinessInspectionReport, BusinessInspectionDailyUsage } from "../models/businessInspection.model.js";
import { hashDeviceIdentifier, isValidDeviceIdentifier, maskDeviceIdentifier, normalizeDeviceIdentifier } from "../services/deviceIdentifier.service.js";
import { enqueueNotification } from "../services/notification.service.js";
import { AppError } from "../utils/AppError.js";
import { consumeBusinessEntitlement } from "../services/businessEntitlements.service.js";
import { InstitutionalBranch, BusinessOrganizationMapping, BusinessReportArtifact } from "../models/businessCommercial.model.js";
import { generatePrivateBusinessReportPdf, resolvePrivateBusinessReportPath } from "../services/businessReportPdf.service.js";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { resolveBusinessEntitlement } from "../services/businessEntitlements.service.js";
import { aggregateDeviceHistory } from "../services/deviceHistory.service.js";
import { BusinessCustomer, BusinessTransaction, BusinessInventoryItem, BusinessStockMovement } from "../models/businessOperations.model.js";

const router = Router();
router.use(authenticate, requirePersistedAccount);
type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
const route = (fn: Handler): RequestHandler => (req, res, next) => { void fn(req as AuthenticatedRequest, res, next).catch(next); };
const actor = (req: AuthenticatedRequest) => { if (!req.user?.id) throw AppError.unauthorized(); return String(req.user.id); };
const dayKey = () => new Date().toISOString().slice(0, 10);
const dailyLimit = () => Math.max(1, Math.min(10000, Number(process.env.BUSINESS_INSPECTION_DAILY_LIMIT || 20)));
const ref = (prefix: string) => `${prefix}-${new Date().toISOString().slice(0,10).replace(/-/g,"")}-${randomBytes(4).toString("hex").toUpperCase()}`;
const oid = (value: string) => { if (!Types.ObjectId.isValid(value)) throw AppError.notFound("Resource not found"); return new Types.ObjectId(value); };

async function context(req: AuthenticatedRequest, permission: string, requireVerified = true) {
  const organizationId = String(req.headers["x-simtrace-organization-id"] || req.query.organizationId || req.body?.organizationId || "");
  if (!Types.ObjectId.isValid(organizationId)) throw AppError.badRequest("Select a valid business organization");
  const partner: any = await InstitutionalPartner.findById(organizationId).lean();
  if (!partner) throw AppError.notFound("Business organization not found");
  const userId = actor(req);
  const member: any = await InstitutionalMember.findOne({ partnerId: partner._id, userId, status: "active" }).lean();
  if (!member && !["admin", "super_admin"].includes(String(req.user?.role || ""))) throw AppError.forbidden("Active business membership required");
  if (requireVerified && !(partner.status === "active" && partner.verificationStatus === "verified" && partner.verificationExpiresAt && new Date(partner.verificationExpiresAt) > new Date())) {
    throw AppError.forbidden("Business verification must be current and the organization active before device inspections are enabled");
  }
  const elevated = ["owner", "institution_admin"].includes(String(member?.role || "")) || ["admin", "super_admin"].includes(String(req.user?.role || ""));
  if (!elevated && !member?.permissions?.includes(permission)) throw AppError.forbidden(`Business permission ${permission} is required`);
  return { partner, member, userId };
}

function applyBranchScope(filter: any, member: any, req: AuthenticatedRequest) {
  const elevated = ["owner","institution_admin"].includes(String(member?.role||"")) || ["admin","super_admin"].includes(String(req.user?.role||""));
  if (!elevated) {
    filter.branchId = { $in: Array.isArray(member?.branchIds) ? member.branchIds : [] };
  }
  return filter;
}

async function audit(userId: string, action: string, organizationId: string, resourceId: string, req: AuthenticatedRequest, metadata: Record<string, unknown> = {}) {
  await AuditLog.create({ userId, action: `BUSINESS_${action}`, resource: "business_inspection", resourceId, ipAddress: req.ip, deviceInfo: req.get("user-agent")?.slice(0,250), metadata: { organizationId, ...metadata } });
}
function resultFor(device: any) {
  if (!device) return { result: "no_adverse_record" as const, sourceRecordFound: false, deviceStatus: undefined, ownershipVerification: undefined, message: "No adverse record was found in SIMTRACE internal device records. This is not universal registry clearance." };
  const status = String(device.status || "unknown").toLowerCase();
  const ownership = String(device.ownershipVerificationStatus || "unknown").toLowerCase();
  if (status === "stolen" || status === "blacklisted") return { result: "reported_stolen" as const, sourceRecordFound: true, deviceStatus: status, ownershipVerification: ownership, message: "SIMTRACE internal records contain a stolen or blacklisted status. Do not treat this device as cleared." };
  if (status === "lost" || status === "recovery_in_progress") return { result: "reported_lost" as const, sourceRecordFound: true, deviceStatus: status, ownershipVerification: ownership, message: "SIMTRACE internal records indicate a lost-device or recovery status. Further review is required." };
  if (device.securityHold || device.locked || device.activeDisputeId || status === "suspended") return { result: "suspicious" as const, sourceRecordFound: true, deviceStatus: status, ownershipVerification: ownership, message: "SIMTRACE internal records contain a security hold, restriction or dispute indicator. Further review is required." };
  if (["removed","revoked","inactive"].includes(status)) return { result: "restricted" as const, sourceRecordFound: true, deviceStatus: status, ownershipVerification: ownership, message: "SIMTRACE internal records show a restricted or inactive device status." };
  if (status === "active" && ownership === "verified") return { result: "no_adverse_record" as const, sourceRecordFound: true, deviceStatus: status, ownershipVerification: ownership, message: "A SIMTRACE device record exists with active status and verified ownership. This is not universal registry clearance." };
  return { result: "incomplete" as const, sourceRecordFound: true, deviceStatus: status, ownershipVerification: ownership, message: "A SIMTRACE record exists, but its status or ownership verification is incomplete. Do not treat this as cleared." };
}
async function consumeUsage(organizationId: any, userId: string, inspectionId: any, key: string) {
  const day = dayKey(); const limit = dailyLimit();
  try { await BusinessInspectionDailyUsage.updateOne({ organizationId, day }, { $setOnInsert: { organizationId, day, used: 0 } }, { upsert: true }); }
  catch (e: any) { if (e?.code !== 11000) throw e; }
  const counter: any = await BusinessInspectionDailyUsage.findOneAndUpdate(
    { organizationId, day, used: { $lt: limit } },
    { $inc: { used: 1 }, $set: { updatedAt: new Date() } },
    { new: true },
  ).lean();
  if (!counter) throw new AppError(`Business daily verification allowance reached (${limit}).`, 429, "BUSINESS_INSPECTION_LIMIT_REACHED");
  try {
    const ledger: any = await BusinessInspectionUsage.create({ organizationId, userId, inspectionId, day, idempotencyKey: `${String(inspectionId)}:${key}`, units: 1, outcome: "consumed" });
    return { ledger, used: counter.used, limit, remaining: Math.max(0, limit-counter.used) };
  } catch (e: any) {
    await BusinessInspectionDailyUsage.updateOne({ organizationId, day, used: { $gt: 0 } }, { $inc: { used: -1 } });
    if (e?.code === 11000) {
      const existing: any = await BusinessInspectionUsage.findOne({ organizationId, idempotencyKey: key }).lean();
      if (existing) return { ledger: existing, used: counter.used, limit, remaining: Math.max(0,limit-counter.used) };
    }
    throw e;
  }
}

router.get("/dashboard", route(async (req,res) => {
  const { partner, userId, member } = await context(req, "business.inspection.read", false);
  const orgId = partner._id; const scoped = applyBranchScope({ organizationId: orgId }, member, req); const now = new Date(); const dayStart = new Date(`${dayKey()}T00:00:00.000Z`); const monthStart = new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));
  const visibleInspectionIds = await BusinessInspection.find(scoped).distinct("_id");
  const customerScope = applyBranchScope({ organizationId: orgId }, member, req);
  const [today,totalMonth,successful,flagged,failed,openCases,staff,daily,customers,transactions,inventory,lowStock,branches] = await Promise.all([
    BusinessInspection.countDocuments({ ...scoped, createdAt: { $gte: dayStart }, status: { $in: ["verified","completed"] } }),
    BusinessInspection.countDocuments({ ...scoped, createdAt: { $gte: monthStart } }),
    BusinessInspection.countDocuments({ ...scoped, status: { $in: ["verified","completed"] } }),
    BusinessInspection.countDocuments({ ...scoped, "verification.result": { $in: ["reported_lost","reported_stolen","suspicious","disputed","restricted"] } }),
    BusinessInspection.countDocuments({ ...scoped, status: "verification_failed" }),
    BusinessInspectionCase.countDocuments({ organizationId: orgId, inspectionId: { $in: visibleInspectionIds }, status: { $in: ["open","in_review"] } }),
    InstitutionalMember.countDocuments({ partnerId: orgId, status: "active" }),
    BusinessInspectionDailyUsage.findOne({ organizationId: orgId, day: dayKey() }).lean(),
    BusinessCustomer.countDocuments(customerScope),
    BusinessTransaction.countDocuments(customerScope),
    BusinessInventoryItem.countDocuments({ ...customerScope, active: true }),
    BusinessInventoryItem.countDocuments({ ...customerScope, active: true, $expr: { $lte: ["$quantity", "$reorderLevel"] } }),
    InstitutionalBranch.countDocuments({ organizationId: orgId, ...(customerScope.branchId ? { _id: customerScope.branchId } : {}) }),
  ]);
  const limit = dailyLimit(); const recent = await BusinessInspection.find(scoped).sort({ createdAt: -1 }).limit(8).select("-imeiHash -matchedDeviceId").lean();
  res.json({ organization: { id: String(orgId), legalName: partner.legalName, verificationStatus: partner.verificationStatus, status: partner.status }, metrics: { inspectionsToday: today, inspectionsThisMonth: totalMonth, successfulVerifications: successful, flaggedDevices: flagged, verificationFailures: failed, openCases, activeStaff: staff, customers, transactions, inventoryItems: inventory, lowStockItems: lowStock, branches, dailyUsed: Number((daily as any)?.used || 0), dailyLimit: limit, dailyRemaining: Math.max(0,limit-Number((daily as any)?.used || 0)) }, recentInspections: recent });
}));

router.get("/usage", route(async (req,res) => {
  const { partner } = await context(req,"business.usage.read",false);
  const day = dayKey(); const limit = dailyLimit(); const counter: any = await BusinessInspectionDailyUsage.findOne({ organizationId: partner._id, day }).lean();
  const recent = await BusinessInspectionUsage.find({ organizationId: partner._id }).sort({ createdAt: -1 }).limit(50).select("userId inspectionId operation day units outcome createdAt").lean();
  res.json({ policy: "SIMTRACE operational daily cap; not a subscription entitlement or billing statement", day, used: Number(counter?.used || 0), limit, remaining: Math.max(0,limit-Number(counter?.used || 0)), recent });
}));

router.post("/inspections", route(async (req,res) => {
  const { partner, member, userId } = await context(req,"business.inspection.create");
  if (!member) throw AppError.forbidden("A business membership is required to create inspections");
  const input = z.object({
    imei: z.string().min(15).max(30),
    deviceType: z.enum(["phone","tablet","laptop","wearable","other"]).default("phone"),
    brand: z.string().trim().max(100).optional(),
    model: z.string().trim().max(120).optional(),
    purpose: z.string().trim().min(3).max(300),
    customerReference: z.string().trim().max(100).optional(),
    transactionReference: z.string().trim().max(100).optional(),
    idempotencyKey: z.string().min(8).max(120).optional(),
    branchId: z.string().optional(),
  }).parse(req.body);
  const creationKey = input.idempotencyKey || req.get("Idempotency-Key");
  if (!creationKey || creationKey.length < 8 || creationKey.length > 120) throw AppError.badRequest("An Idempotency-Key is required for inspection creation");
  const existingInspection: any = await BusinessInspection.findOne({ organizationId: partner._id, creationIdempotencyKey: creationKey }).select("-imeiHash -matchedDeviceId").lean();
  if (existingInspection) { res.json({ inspection: existingInspection, duplicate: true, next: existingInspection.verification ? "complete" : "verify" }); return; }
  if (input.branchId) {
    const branch = await InstitutionalBranch.findOne({ _id: input.branchId, organizationId: partner._id, status: "active" }).select("_id").lean();
    if (!branch) throw AppError.forbidden("Selected branch is unavailable for new inspections");
    const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
    if(!elevated && !(member?.branchIds||[]).some((id:any)=>String(id)===String(input.branchId))) throw AppError.forbidden("Selected branch is outside your assigned scope");
  }
  const imei = normalizeDeviceIdentifier(input.imei);
  if (!isValidDeviceIdentifier(imei)) throw AppError.badRequest("Enter a valid 15-digit IMEI with a valid check digit, or a supported 16–17 digit device identifier");
  const imeiHash = hashDeviceIdentifier(imei);
  const matchedDevice: any = await Device.findOne({ $or: [{ imeiHash }, { imei }] }).select("_id").lean();
  const inspection: any = await BusinessInspection.create({
    inspectionRef: ref("INS"), creationIdempotencyKey: creationKey, organizationId: partner._id, branchId: input.branchId || null, createdBy: userId, membershipId: member?._id,
    imeiHash, matchedDeviceId: matchedDevice?._id, maskedImei: maskDeviceIdentifier(imei), deviceType: input.deviceType,
    brand: input.brand, model: input.model, purpose: input.purpose,
    customerReference: input.customerReference, transactionReference: input.transactionReference, status: "draft",
  });
  await audit(userId,"INSPECTION_CREATED",String(partner._id),String(inspection._id),req,{inspectionRef:inspection.inspectionRef});
  const safeInspection = inspection.toObject(); delete safeInspection.imeiHash; delete safeInspection.matchedDeviceId;
  res.status(201).json({ inspection: safeInspection, next: "verify" });
}));

router.get("/inspections", route(async (req,res) => {
  const { partner, member } = await context(req,"business.inspection.read",false);
  const page = Math.max(1, Number(req.query.page || 1)); const limit = Math.min(100,Math.max(1,Number(req.query.limit || 20)));
  const filter: any = applyBranchScope({ organizationId: partner._id }, member, req);
  if (req.query.branchId) filter.$and = [...(filter.$and || []), { branchId: req.query.branchId }];
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.result) filter["verification.result"] = String(req.query.result);
  if (req.query.q) filter.$or = [{ inspectionRef: { $regex: String(req.query.q).slice(0,50), $options: "i" } },{ maskedImei: { $regex: String(req.query.q).slice(0,30), $options: "i" } }];
  const [items,total] = await Promise.all([BusinessInspection.find(filter).sort({createdAt:-1}).skip((page-1)*limit).limit(limit).select("-imeiHash -matchedDeviceId").lean(),BusinessInspection.countDocuments(filter)]);
  res.json({ items, page, limit, total, pages: Math.ceil(total/limit) });
}));

router.get("/inspections/:inspectionId", route(async (req,res) => {
  const { partner, member } = await context(req,"business.inspection.read",false);
  const inspection: any = await BusinessInspection.findOne(applyBranchScope({ _id: oid(req.params.inspectionId), organizationId: partner._id },member,req)).select("-imeiHash -matchedDeviceId").lean();
  if (!inspection) throw AppError.notFound("Inspection not found");
  res.json({ inspection });
}));

router.get("/inspections/:inspectionId/device-history", route(async(req,res)=>{
  const {partner,member}=await context(req,"business.inspection.read",false);
  const inspection:any=await BusinessInspection.findOne(applyBranchScope({_id:oid(req.params.inspectionId),organizationId:partner._id},member,req)).select("matchedDeviceId branchId inspectionRef").lean();
  if(!inspection)throw AppError.notFound("Inspection not found");
  if(!inspection.matchedDeviceId){res.json({device:null,events:[],coverage:{device:false},message:"No canonical SIMTRACE Device record was matched for this inspection."});return;}
  const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  const branchIds=elevated?(await InstitutionalBranch.find({organizationId:partner._id}).distinct("_id")).map((id:any)=>String(id)):(member?.branchIds||[]).map((id:any)=>String(id));
  const history=await aggregateDeviceHistory(String(inspection.matchedDeviceId),{role:"repair_manager",organizationId:String(partner._id),branchIds,includeUnassignedBranch:elevated,limit:100,before:typeof req.query.before==="string"?req.query.before:undefined});
  if(!history)throw AppError.notFound("Canonical device record not found");
  const events=(history.events||[]).filter((event:any)=>event.visibility!=="owner_or_reviewer"||elevated);
  res.json({...history,events,inspectionRef:inspection.inspectionRef,scope:"Current organization and authorized branch encounters only",externalRegistry:"not_checked"});
}));

router.post("/inspections/:inspectionId/verify", route(async (req,res) => {
  const { partner, member, userId } = await context(req,"business.verification.execute");
  const input = z.object({ idempotencyKey: z.string().min(8).max(120) }).parse(req.body);
  const claimed: any = await BusinessInspection.findOneAndUpdate(
    applyBranchScope({ _id: oid(req.params.inspectionId), organizationId: partner._id, status: "draft", verification: { $exists: false } },member,req),
    { $set: { status: "verifying" } }, { new: true }
  );
  if (!claimed) {
    const existing: any = await BusinessInspection.findOne({ _id: oid(req.params.inspectionId), organizationId: partner._id }).select("-imeiHash -matchedDeviceId").lean();
    if (!existing) throw AppError.notFound("Inspection not found");
    if (existing.verification) { res.json({ inspection: existing, duplicate: true }); return; }
    throw new AppError("This inspection is already being verified or is not eligible for verification", 409, "INSPECTION_NOT_READY");
  }
  const inspection: any = claimed;
  let usage: any;
  try {
    usage = await consumeBusinessEntitlement({ partnerId: String(partner._id), featureKey: "business.device_verification", operation: "internal_verification", actorUserId: userId, resourceReference: String(inspection._id), idempotencyKey: `${String(inspection._id)}:${input.idempotencyKey}`, branchId: inspection.branchId ? String(inspection.branchId) : undefined });
    const device: any = inspection.matchedDeviceId ? await Device.findById(inspection.matchedDeviceId).select("status ownershipVerificationStatus securityHold locked activeDisputeId").lean() : null;
    const incidentRows: any[] = inspection.matchedDeviceId ? await LostDeviceReport.find({ deviceId: inspection.matchedDeviceId }).select("_id caseReference classification status active createdAt updatedAt history recoveryUpdates").sort({ createdAt: 1 }).lean() : [];
    const incidentSnapshot = incidentRows.map((r: any) => ({ reportId: String(r._id), reportRef: r.caseReference, classification: r.classification, statusAtInspection: r.status, activeAtInspection: Boolean(r.active), submittedAt: r.createdAt, updatedAt: r.updatedAt, chronology: (r.history || []).map((h: any) => ({ action: h.action, fromStatus: h.fromStatus, toStatus: h.toStatus, occurredAt: h.occurredAt })), recoveryEvents: (r.recoveryUpdates || []).map((h: any) => ({ submittedAt: h.submittedAt, possessionStatus: h.possessionStatus })) }));
    let outcome = resultFor(device);
    const activeIncident = incidentRows.find((r: any) => r.active && !['REJECTED','WITHDRAWN','CLOSED','RECOVERED_CONFIRMED'].includes(String(r.status)));
    if (activeIncident && outcome.result === 'no_adverse_record') { const incidentResult = ['UNDER_REVIEW','ESCALATED'].includes(String(activeIncident.status)) ? 'suspicious' as const : activeIncident.classification === 'confirmed_theft' ? 'reported_stolen' as const : 'reported_lost' as const; outcome = { result: incidentResult, sourceRecordFound: true, deviceStatus: device?.status, ownershipVerification: device?.ownershipVerificationStatus, message: 'SIMTRACE has an active lost-device or theft report linked to this device. The report status and review history are shown without disclosing owner identity. An unreviewed report is not a confirmed theft finding.' }; }
    inspection.incidentSnapshot = incidentSnapshot;
    inspection.sourceCoverage = ['simtrace_internal', 'lost_device_incidents'];
    inspection.verification = { source: "simtrace_internal", ...outcome, checkedAt: new Date(), maskedIdentifier: inspection.maskedImei };
    inspection.status = "verified";
    inspection.usageLedgerId = usage.ledger._id;
    await inspection.save();
  } catch (error) {
    await BusinessInspection.updateOne({ _id: inspection._id, organizationId: partner._id, status: "verifying" }, { $set: { status: "draft" } });
    throw error;
  }
  await audit(userId,"VERIFICATION_EXECUTED",String(partner._id),String(inspection._id),req,{inspectionRef:inspection.inspectionRef,result:outcome.result,source:"simtrace_internal"});
  if (["reported_lost","reported_stolen","suspicious","disputed","restricted"].includes(outcome.result)) {
    const c: any = await BusinessInspectionCase.findOneAndUpdate({ organizationId: partner._id, inspectionId: inspection._id }, { $setOnInsert: { caseRef: ref("CASE"), organizationId: partner._id, inspectionId: inspection._id, type: outcome.result === "reported_stolen" ? "reported_stolen" : outcome.result === "reported_lost" ? "reported_lost" : outcome.result, severity: ["reported_stolen","restricted"].includes(outcome.result) ? "critical" : "high", status: "open", createdBy: userId } }, { upsert: true, new: true });
    const recipients = await InstitutionalMember.find({ partnerId: partner._id, status: "active", role: { $in: ["owner","institution_admin","compliance_officer"] } }).distinct("userId");
    await enqueueNotification({ eventType:"business.device_flagged",source:"business-inspection",recipients,title:"Device inspection requires attention",message:`Inspection ${inspection.inspectionRef} returned ${outcome.result}. Review the business case.`,actorId:userId,organizationId:String(partner._id),resourceId:String(c._id),resourceUrl:"/business/alerts",severity:"warning",notificationType:"CASE_ALERT",idempotencyKey:`business-flagged:${String(inspection._id)}` });
  }
  const safeInspection = inspection.toObject(); delete safeInspection.imeiHash; delete safeInspection.matchedDeviceId;
  res.json({ inspection: safeInspection, usage: { used: usage.used, limit: usage.limit, remaining: usage.remaining }, duplicate: false });
}));

router.post("/inspections/:inspectionId/complete", route(async (req,res) => {
  const { partner, member, userId } = await context(req,"business.inspection.create");
  const inspection: any = await BusinessInspection.findOne(applyBranchScope({ _id: oid(req.params.inspectionId), organizationId: partner._id },member,req));
  if (!inspection) throw AppError.notFound("Inspection not found");
  if (!inspection.verification) throw new AppError("Verify the device before completing the inspection", 409, "INSPECTION_NOT_VERIFIED");
  inspection.status = "completed"; inspection.completedAt = new Date(); await inspection.save();
  await audit(userId,"INSPECTION_COMPLETED",String(partner._id),String(inspection._id),req,{inspectionRef:inspection.inspectionRef});
  const safeInspection = inspection.toObject(); delete safeInspection.imeiHash; delete safeInspection.matchedDeviceId;
  res.json({ inspection: safeInspection });
}));

router.get("/reports", route(async (req,res) => {
  const { partner, member } = await context(req,"business.report.read",false);
  const scopedInspections = await BusinessInspection.find(applyBranchScope({organizationId:partner._id},member,req)).distinct("_id");
  const reports = await BusinessInspectionReport.find({ organizationId: partner._id, inspectionId:{$in:scopedInspections} }).sort({createdAt:-1}).limit(100).select("-snapshot").lean();
  res.json({ reports });
}));
router.post("/inspections/:inspectionId/reports", route(async (req,res) => {
  const { partner, member, userId } = await context(req,"business.report.generate");
  const inspection: any = await BusinessInspection.findOne(applyBranchScope({ _id: oid(req.params.inspectionId), organizationId: partner._id },member,req)).select("-imeiHash -matchedDeviceId").lean();
  if (!inspection || !inspection.verification) throw AppError.notFound("Verified inspection not found");
  await resolveBusinessEntitlement(String(partner._id), "business.report_generation");
  const report: any = await BusinessInspectionReport.create({
    reportRef: ref("RPT"), organizationId: partner._id, inspectionId: inspection._id, generatedBy: userId,
    snapshot: { brand: inspection.brand, model: inspection.model, deviceType: inspection.deviceType, maskedImei: inspection.maskedImei, inspectionRef: inspection.inspectionRef, purpose: inspection.purpose, organizationName: partner.legalName, verification: inspection.verification, createdAt: inspection.createdAt, completedAt: inspection.completedAt || null },
  });
  const artifact = await generatePrivateBusinessReportPdf({ reportId:String(report._id), organizationId:String(partner._id), branchId:inspection.branchId?String(inspection.branchId):undefined, generatedBy:userId, reportRef:report.reportRef, snapshot:report.snapshot });
  await consumeBusinessEntitlement({ partnerId:String(partner._id), featureKey:"business.report_generation", operation:"report_generation", actorUserId:userId, resourceReference:String(report._id), idempotencyKey:`report:${String(report._id)}` });
  await audit(userId,"REPORT_GENERATED",String(partner._id),String(report._id),req,{reportRef:report.reportRef,inspectionRef:inspection.inspectionRef,sha256:artifact.sha256});
  res.status(201).json({ report: { _id: report._id, reportRef: report.reportRef, inspectionId: report.inspectionId, createdAt: report.createdAt, pdfAvailable:true } });
}));
router.get("/reports/:reportId", route(async (req,res) => {
  const { partner, member, userId } = await context(req,"business.report.read",false);
  const report: any = await BusinessInspectionReport.findOne({ _id: oid(req.params.reportId), organizationId: partner._id }).lean();
  if (!report) throw AppError.notFound("Report not found");
  const visibleInspection = await BusinessInspection.findOne(applyBranchScope({_id:report.inspectionId,organizationId:partner._id},member,req)).select("_id").lean();
  if(!visibleInspection) throw AppError.notFound("Report not found");
  const artifact:any = await BusinessReportArtifact.findOne({reportId:report._id,organizationId:partner._id,status:"available"}).lean();
  await audit(userId,"REPORT_ACCESSED",String(partner._id),String(report._id),req,{reportRef:report.reportRef,pdfAvailable:Boolean(artifact)});
  res.json({ report: { _id: report._id, reportRef: report.reportRef, snapshot: report.snapshot, createdAt: report.createdAt, pdfAvailable:Boolean(artifact), downloadUrl:artifact?`/api/business/reports/${report._id}/download`:undefined } });
}));

router.get("/reports/:reportId/download", route(async (req,res) => {
  const { partner, member, userId } = await context(req,"business.report.read",false);
  const report:any=await BusinessInspectionReport.findOne({_id:oid(req.params.reportId),organizationId:partner._id}).lean();
  if(!report) throw AppError.notFound("Report not found");
  const visibleInspection=await BusinessInspection.findOne(applyBranchScope({_id:report.inspectionId,organizationId:partner._id},member,req)).select("_id").lean();
  if(!visibleInspection) throw AppError.notFound("Report not found");
  const artifact:any=await BusinessReportArtifact.findOne({reportId:report._id,organizationId:partner._id,status:"available"}).lean();
  if(!artifact || (artifact.expiresAt && artifact.expiresAt<=new Date())) throw AppError.notFound("Report PDF is unavailable or expired");
  const filePath=resolvePrivateBusinessReportPath(artifact.storageKey); const fileStat=await stat(filePath);
  await audit(userId,"REPORT_DOWNLOADED",String(partner._id),String(report._id),req,{reportRef:report.reportRef,sha256:artifact.sha256});
  res.setHeader("Content-Type","application/pdf"); res.setHeader("Content-Length",fileStat.size); res.setHeader("Content-Disposition",`attachment; filename="${report.reportRef}.pdf"`); res.setHeader("Cache-Control","private, no-store");
  createReadStream(filePath).pipe(res);
}));
router.get("/cases", route(async (req,res) => {
  const { partner, member } = await context(req,"business.case.read",false);
  const scopedInspections = await BusinessInspection.find(applyBranchScope({organizationId:partner._id},member,req)).distinct("_id");
  const cases = await BusinessInspectionCase.find({ organizationId: partner._id, inspectionId:{$in:scopedInspections} }).sort({createdAt:-1}).limit(100).lean();
  res.json({ cases });
}));
router.patch("/cases/:caseId", route(async (req,res) => {
  const { partner, member, userId } = await context(req,"business.case.resolve");
  const input = z.object({ status: z.enum(["open","in_review","resolved","closed"]).optional(), assignedTo: z.string().max(120).optional(), note: z.string().trim().max(2000).optional(), resolution: z.string().trim().min(3).max(1000).optional() }).refine(v => Object.keys(v).length > 0).parse(req.body);
  const visibleInspections = await BusinessInspection.find(applyBranchScope({organizationId:partner._id},member,req)).distinct("_id");
  const item: any = await BusinessInspectionCase.findOne({ _id: oid(req.params.caseId), organizationId: partner._id, inspectionId:{$in:visibleInspections} });
  if (!item) throw AppError.notFound("Case not found");
  if (input.status === "closed" && !input.resolution) throw AppError.badRequest("A resolution reason is required to close a case");
  if (input.assignedTo !== undefined) {
    if (input.assignedTo) {
      const assignee = await InstitutionalMember.findOne({ partnerId: partner._id, userId: input.assignedTo, status: "active" }).select("_id").lean();
      if (!assignee) throw AppError.badRequest("Case assignee must be an active member of this business");
    }
    item.assignedTo = input.assignedTo;
  }
  if (input.note) item.notes.push({ authorId:userId, body:input.note, createdAt:new Date() });
  if (input.resolution) item.resolution = input.resolution;
  if (input.status) { item.status = input.status; if (input.status === "closed") item.closedAt = new Date(); }
  await item.save();
  await audit(userId,"CASE_UPDATED",String(partner._id),String(item._id),req,{caseRef:item.caseRef,status:item.status});
  res.json({ case: item });
}));


router.get("/branches", route(async (req,res) => {
  const { partner, member } = await context(req,"business.branch.read",false);
  const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  const branches = await InstitutionalBranch.find({ organizationId: partner._id, ...(!elevated ? { _id: { $in: member?.branchIds || [] } } : {}) }).sort({name:1}).lean();
  res.json({ branches });
}));
router.post("/branches", route(async (req,res) => {
  const { partner, userId } = await context(req,"business.branch.manage");
  const input = z.object({ code:z.string().trim().min(2).max(30), name:z.string().trim().min(2).max(120), address:z.string().max(500).optional(), county:z.string().max(100).optional(), country:z.string().length(2).default("KE"), contactEmail:z.string().email().optional(), contactPhone:z.string().max(40).optional(), managerUserId:z.string().optional() }).parse(req.body);
  const branch = await InstitutionalBranch.create({ ...input, organizationId:partner._id, createdBy:userId });
  await audit(userId,"BRANCH_CREATED",String(partner._id),String(branch._id),req,{branchCode:branch.code});
  res.status(201).json({branch});
}));
router.patch("/branches/:branchId", route(async (req,res) => {
  const { partner, userId } = await context(req,"business.branch.manage");
  const input = z.object({name:z.string().trim().min(2).max(120).optional(),address:z.string().max(500).optional(),county:z.string().max(100).optional(),managerUserId:z.string().nullable().optional(),status:z.enum(["active","suspended","closed"]).optional()}).refine(v=>Object.keys(v).length>0).parse(req.body);
  const branch:any = await InstitutionalBranch.findOne({ _id:oid(req.params.branchId), organizationId:partner._id });
  if(!branch) throw AppError.notFound("Branch not found");
  Object.assign(branch,input); if(input.status==="closed") branch.closedAt=new Date(); await branch.save();
  await audit(userId,"BRANCH_UPDATED",String(partner._id),String(branch._id),req,{status:branch.status});
  res.json({branch});
}));
router.get("/commercial/entitlement", route(async (req,res) => {
  const { partner } = await context(req,"business.usage.read",false);
  const mapping:any = await BusinessOrganizationMapping.findOne({partnerId:partner._id}).lean();
  if(!mapping) { res.json({mappingStatus:"unmapped",entitlements:[]}); return; }
  const { getPostgresPool } = await import("../db/postgres.js");
  const { rows } = await getPostgresPool().query(
    `select s.id subscription_id,s.status,p.code plan_code,p.name plan_name,s.current_period_start,s.current_period_end,
      coalesce(jsonb_object_agg(coalesce(le.feature_key,pe.feature_key),jsonb_build_object('enabled',coalesce(le.enabled,pe.enabled,false),'quantity',coalesce(le.quantity,pe.quantity))) filter(where coalesce(le.feature_key,pe.feature_key) is not null),'{}'::jsonb) entitlements
     from subscriptions s join subscription_plans p on p.id=s.plan_id
     left join license_entitlements le on le.organization_id=s.organization_id
     left join commercial_plan_entitlements pe on pe.plan_id=p.id and pe.feature_key=le.feature_key
     where s.organization_id=$1 group by s.id,p.code,p.name`,[mapping.commercialOrganizationId]);
  res.json({mappingStatus:mapping.status,subscription:rows[0]||null});
}));


router.get("/admin/organization-mappings", route(async (req,res) => {
  if (!["admin","super_admin"].includes(String(req.user?.role||""))) throw AppError.forbidden();
  const rows = await BusinessOrganizationMapping.find({}).sort({createdAt:-1}).limit(200).lean();
  res.json({mappings:rows});
}));
router.post("/admin/organization-mappings", route(async (req,res) => {
  if (String(req.user?.role||"") !== "super_admin") throw AppError.forbidden("Super Admin is required to establish commercial identity mappings");
  const userId = actor(req);
  const input = z.object({partnerId:z.string(),commercialOrganizationId:z.string().uuid(),reviewNote:z.string().trim().min(10).max(1000)}).parse(req.body);
  const partner:any = await InstitutionalPartner.findById(input.partnerId).lean();
  if(!partner || partner.status!=="active" || partner.verificationStatus!=="verified" || !partner.registrationNumber) throw AppError.forbidden("Business must have current verified registration before commercial mapping");
  const { getPostgresPool } = await import("../db/postgres.js");
  const commercialOrg = await getPostgresPool().query("select id,status,type from organizations where id=$1",[input.commercialOrganizationId]);
  if(!commercialOrg.rows[0] || commercialOrg.rows[0].status!=="active" || !["enterprise","business"].includes(String(commercialOrg.rows[0].type))) throw AppError.badRequest("Commercial organization must exist, be active and be a business organization");
  const mapping = await BusinessOrganizationMapping.create({
    partnerId:partner._id,commercialOrganizationId:input.commercialOrganizationId,registrationNumber:partner.registrationNumber,
    status:"active",verificationStatus:"verified",createdBy:userId,reviewedBy:userId,reviewedAt:new Date(),reviewNote:input.reviewNote,
    history:[{action:"created_and_verified",actorId:userId,at:new Date(),note:input.reviewNote}],
  });
  await audit(userId,"COMMERCIAL_MAPPING_CREATED",String(partner._id),String(mapping._id),req,{commercialOrganizationId:input.commercialOrganizationId});
  res.status(201).json({mapping});
}));
router.patch("/admin/organization-mappings/:mappingId/status", route(async (req,res) => {
  if (String(req.user?.role||"") !== "super_admin") throw AppError.forbidden("Super Admin is required to change commercial identity mappings");
  const userId=actor(req); const input=z.object({status:z.enum(["active","suspended","revoked"]),reason:z.string().trim().min(10).max(1000)}).parse(req.body);
  const mapping:any=await BusinessOrganizationMapping.findById(oid(req.params.mappingId)); if(!mapping) throw AppError.notFound("Mapping not found");
  mapping.status=input.status; if(input.status==="suspended")mapping.suspendedAt=new Date(); if(input.status==="revoked")mapping.revokedAt=new Date();
  mapping.history.push({action:input.status,actorId:userId,at:new Date(),note:input.reason}); await mapping.save();
  await audit(userId,"COMMERCIAL_MAPPING_STATUS_CHANGED",String(mapping.partnerId),String(mapping._id),req,{status:input.status});
  res.json({mapping});
}));


// Organization-scoped customer records. Only the minimum contact data required for business service is collected.
router.get("/customers", route(async (req,res) => {
  const { partner, member } = await context(req,"business.customer.read",false);
  const filter:any = applyBranchScope({ organizationId: partner._id },member,req);
  const q=String(req.query.q||"").trim().slice(0,80);
  if(q) filter.$or=[{name:{$regex:q,$options:"i"}},{customerRef:{$regex:q,$options:"i"}},{phone:{$regex:q,$options:"i"}}];
  const page=Math.max(1,Number(req.query.page||1)), limit=Math.min(100,Math.max(1,Number(req.query.limit||20)));
  const [items,total]=await Promise.all([BusinessCustomer.find(filter).sort({createdAt:-1}).skip((page-1)*limit).limit(limit).select("-userId").lean(),BusinessCustomer.countDocuments(filter)]);
  res.json({items,total,page,limit});
}));
router.post("/customers", route(async (req,res) => {
  const { partner, member, userId }=await context(req,"business.customer.create");
  const input=z.object({name:z.string().trim().min(2).max(160),phone:z.string().trim().max(40).optional(),email:z.string().trim().email().max(254).optional(),branchId:z.string().optional(),communicationConsent:z.boolean().default(false)}).parse(req.body);
  let branchId:any=null;
  const customerElevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  if(!customerElevated && !input.branchId) throw AppError.badRequest("Select one of your assigned branches");
  if(input.branchId){const branch=await InstitutionalBranch.findOne({_id:oid(input.branchId),organizationId:partner._id,status:"active"}).select("_id").lean();if(!branch)throw AppError.forbidden("Branch is unavailable");branchId=branch._id;}
  if(!["owner","institution_admin"].includes(String(member?.role||"")) && !["admin","super_admin"].includes(String(req.user?.role||"")) && branchId && !(member?.branchIds||[]).some((id:any)=>String(id)===String(branchId))) throw AppError.forbidden("Customer branch is outside your assigned scope");
  const customer:any=await BusinessCustomer.create({organizationId:partner._id,branchId,customerRef:ref("CUS"),name:input.name,phone:input.phone,email:input.email,communicationConsent:input.communicationConsent,createdBy:userId});
  await audit(userId,"CUSTOMER_CREATED",String(partner._id),String(customer._id),req,{customerRef:customer.customerRef});
  const safe=customer.toObject();delete safe.userId;res.status(201).json({customer:safe});
}));
router.get("/transactions", route(async (req,res) => {
  const { partner, member }=await context(req,"business.transaction.read",false);
  const filter:any=applyBranchScope({organizationId:partner._id},member,req);
  const items=await BusinessTransaction.find(filter).sort({createdAt:-1}).limit(100).populate("customerId","customerRef name").lean();
  res.json({items});
}));
router.post("/transactions", route(async (req,res) => {
  const { partner, member, userId }=await context(req,"business.transaction.create");
  const input=z.object({customerId:z.string(),type:z.enum(["device_purchase","device_sale","trade_in","repair_service","inspection","accessory_sale","other"]),description:z.string().trim().min(3).max(1000),amountMinor:z.number().int().min(0).max(100000000000),currency:z.string().regex(/^[A-Z]{3}$/),branchId:z.string().optional(),relatedInspectionId:z.string().optional()}).parse(req.body);
  const customer:any=await BusinessCustomer.findOne(applyBranchScope({_id:oid(input.customerId),organizationId:partner._id},member,req)).select("_id").lean();
  if(!customer)throw AppError.notFound("Customer not found");
  const transactionElevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  let branchId:any=null;
  if(!transactionElevated && !input.branchId) throw AppError.badRequest("Select one of your assigned branches");
  if(input.branchId){const branch=await InstitutionalBranch.findOne({_id:oid(input.branchId),organizationId:partner._id,status:"active"}).select("_id").lean();if(!branch)throw AppError.forbidden("Branch is unavailable");branchId=branch._id;}
  if(branchId && !transactionElevated && !(member?.branchIds||[]).some((id:any)=>String(id)===String(branchId))) throw AppError.forbidden("Transaction branch is outside your assigned scope");
  if(input.relatedInspectionId){const inspection=await BusinessInspection.findOne(applyBranchScope({_id:oid(input.relatedInspectionId),organizationId:partner._id},member,req)).select("_id").lean();if(!inspection)throw AppError.notFound("Related inspection not found");}
  const tx:any=await BusinessTransaction.create({organizationId:partner._id,branchId,transactionRef:ref("TXN"),customerId:customer._id,type:input.type,description:input.description,amountMinor:input.amountMinor,currency:input.currency,relatedInspectionId:input.relatedInspectionId?oid(input.relatedInspectionId):undefined,createdBy:userId});
  await audit(userId,"TRANSACTION_RECORDED",String(partner._id),String(tx._id),req,{transactionRef:tx.transactionRef});
  res.status(201).json({transaction:tx});
}));

router.get("/inventory/items", route(async (req,res) => {
  const {partner,member}=await context(req,"business.inventory.read",false);
  const filter:any=applyBranchScope({organizationId:partner._id,active:true},member,req);
  if(req.query.branchId)filter.branchId=oid(String(req.query.branchId));
  const items=await BusinessInventoryItem.find(filter).sort({name:1}).limit(500).lean();
  res.json({items});
}));
router.post("/inventory/items", route(async (req,res) => {
  const {partner,member,userId}=await context(req,"business.inventory.manage");
  const input=z.object({branchId:z.string(),sku:z.string().trim().min(1).max(80),name:z.string().trim().min(2).max(180),category:z.string().trim().min(2).max(100),unit:z.string().trim().max(30).default("unit"),reorderLevel:z.number().int().min(0).max(100000000)}).parse(req.body);
  const branch:any=await InstitutionalBranch.findOne({_id:oid(input.branchId),organizationId:partner._id,status:"active"}).select("_id").lean();if(!branch)throw AppError.forbidden("Active organization branch required");
  if(!["owner","institution_admin"].includes(String(member?.role||""))&&!["admin","super_admin"].includes(String(req.user?.role||""))&&!(member?.branchIds||[]).some((id:any)=>String(id)===String(branch._id)))throw AppError.forbidden("Branch is outside your assigned scope");
  const item:any=await BusinessInventoryItem.create({organizationId:partner._id,branchId:branch._id,itemRef:ref("STK"),sku:input.sku,name:input.name,category:input.category,unit:input.unit,reorderLevel:input.reorderLevel,createdBy:userId});
  await audit(userId,"INVENTORY_ITEM_CREATED",String(partner._id),String(item._id),req,{itemRef:item.itemRef});
  res.status(201).json({item});
}));
router.post("/inventory/items/:itemId/movements", route(async (req,res) => {
  const {partner,member,userId}=await context(req,"business.inventory.move");
  const input=z.object({type:z.enum(["opening","received","issued","sale","repair_consumption","return","adjustment","damaged"]),quantity:z.number().int().min(1).max(1000000),direction:z.enum(["in","out"]),reason:z.string().trim().min(3).max(500),idempotencyKey:z.string().min(8).max(120),relatedReference:z.string().max(120).optional()}).parse(req.body);
  const inboundTypes=["opening","received","return"];
  const outboundTypes=["issued","sale","repair_consumption","damaged"];
  if(inboundTypes.includes(input.type) && input.direction!=="in") throw AppError.badRequest("This stock movement type must increase stock");
  if(outboundTypes.includes(input.type) && input.direction!=="out") throw AppError.badRequest("This stock movement type must decrease stock");
  const existing=await BusinessStockMovement.findOne({organizationId:partner._id,idempotencyKey:input.idempotencyKey}).lean();
  if(existing){res.json({movement:existing,duplicate:true});return;}
  const filter:any=applyBranchScope({_id:oid(req.params.itemId),organizationId:partner._id,active:true},member,req);
  const delta=input.direction==="in"?input.quantity:-input.quantity;
  const session=await mongoose.startSession();
  let movement:any;
  try{
    await session.withTransaction(async()=>{
      const item:any=await BusinessInventoryItem.findOneAndUpdate({...filter,...(delta<0?{quantity:{$gte:input.quantity}}:{})},{$inc:{quantity:delta}},{new:true,session});
      if(!item)throw new AppError("Inventory item unavailable or insufficient stock",409,"INSUFFICIENT_STOCK");
      movement=(await BusinessStockMovement.create([{organizationId:partner._id,branchId:item.branchId,itemId:item._id,movementRef:ref("MOV"),idempotencyKey:input.idempotencyKey,type:input.type,delta,balanceAfter:item.quantity,reason:input.reason,relatedReference:input.relatedReference,actorId:userId}],{session}))[0];
    });
  }finally{await session.endSession();}
  await audit(userId,"STOCK_MOVEMENT_RECORDED",String(partner._id),String(movement._id),req,{movementRef:movement.movementRef,delta});
  res.status(201).json({movement});
}));
router.get("/inventory/movements", route(async(req,res)=>{
  const {partner,member}=await context(req,"business.inventory.read",false);
  const filter:any=applyBranchScope({organizationId:partner._id},member,req);
  if(req.query.branchId)filter.branchId=oid(String(req.query.branchId));
  const items=await BusinessStockMovement.find(filter).sort({createdAt:-1}).limit(200).populate("itemId","itemRef sku name").lean();
  res.json({items});
}));



// Procurement extends the existing BusinessInventoryItem/BusinessStockMovement ledger.
router.get("/suppliers", route(async (req,res) => {
  const {partner,member}=await context(req,"business.suppliers.read",false);
  const suppliers=await BusinessSupplier.find({organizationId:partner._id,status:{$ne:"closed"}}).sort({name:1}).limit(500).lean();
  res.json({suppliers});
}));
router.post("/suppliers", route(async (req,res) => {
  const {partner,userId}=await context(req,"business.suppliers.manage");
  const input=z.object({name:z.string().trim().min(2).max(180),email:z.string().email().max(254).optional(),phone:z.string().trim().max(40).optional(),address:z.string().trim().max(500).optional(),categories:z.array(z.string().trim().min(1).max(100)).max(30).default([])}).parse(req.body);
  const supplier=await BusinessSupplier.create({organizationId:partner._id,supplierRef:ref("SUP"),...input,createdBy:userId});
  await audit(userId,"SUPPLIER_CREATED",String(partner._id),String(supplier._id),req,{supplierRef:supplier.supplierRef});
  res.status(201).json({supplier});
}));
router.get("/purchase-orders", route(async(req,res)=>{
  const {partner,member}=await context(req,"business.purchase_orders.read",false);
  const filter:any=applyBranchScope({organizationId:partner._id},member,req);
  const orders=await BusinessPurchaseOrder.find(filter).sort({createdAt:-1}).limit(200).populate("supplierId","supplierRef name").populate("branchId","code name").lean();
  res.json({orders});
}));
router.post("/purchase-orders", route(async(req,res)=>{
  const {partner,member,userId}=await context(req,"business.purchase_orders.create");
  const input=z.object({branchId:z.string(),supplierId:z.string(),currency:z.string().regex(/^[A-Z]{3}$/),expectedAt:z.string().datetime().optional(),lines:z.array(z.object({itemId:z.string(),quantity:z.number().int().min(1).max(1000000),unitCostMinor:z.number().int().min(0).max(100000000000)})).min(1).max(100)}).parse(req.body);
  const branch:any=await InstitutionalBranch.findOne({_id:oid(input.branchId),organizationId:partner._id,status:"active"}).select("_id").lean();
  if(!branch)throw AppError.forbidden("Receiving branch is unavailable");
  const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  if(!elevated && !(member?.branchIds||[]).some((x:any)=>String(x)===String(branch._id)))throw AppError.forbidden("Receiving branch is outside your scope");
  const supplier:any=await BusinessSupplier.findOne({_id:oid(input.supplierId),organizationId:partner._id,status:"active"}).select("_id").lean();
  if(!supplier)throw AppError.notFound("Active supplier not found");
  let totalMinor=0; const lines:any[]=[];
  for(const line of input.lines){
    const item:any=await BusinessInventoryItem.findOne({_id:oid(line.itemId),organizationId:partner._id,branchId:branch._id,active:true}).select("_id sku name").lean();
    if(!item)throw AppError.notFound("An inventory item is unavailable at the receiving branch");
    const lineTotal=line.quantity*line.unitCostMinor;
    if(!Number.isSafeInteger(lineTotal)||!Number.isSafeInteger(totalMinor+lineTotal))throw AppError.badRequest("Purchase order total exceeds supported integer range");
    totalMinor+=lineTotal; lines.push({...line,itemId:item._id,sku:item.sku,name:item.name,receivedQuantity:0});
  }
  const order=await BusinessPurchaseOrder.create({organizationId:partner._id,branchId:branch._id,supplierId:supplier._id,orderRef:ref("PO"),lines,currency:input.currency,totalMinor,expectedAt:input.expectedAt?new Date(input.expectedAt):undefined,createdBy:userId,status:"draft"});
  await audit(userId,"PURCHASE_ORDER_CREATED",String(partner._id),String(order._id),req,{orderRef:order.orderRef,totalMinor});
  res.status(201).json({order});
}));
router.post("/purchase-orders/:orderId/submit", route(async(req,res)=>{
  const {partner,member,userId}=await context(req,"business.purchase_orders.create");
  const filter:any=applyBranchScope({_id:oid(req.params.orderId),organizationId:partner._id,status:"draft"},member,req);
  const order:any=await BusinessPurchaseOrder.findOneAndUpdate(filter,{$set:{status:"submitted"}},{new:true});
  if(!order)throw new AppError("Purchase order is unavailable or not a draft",409,"PURCHASE_ORDER_CONFLICT");
  await audit(userId,"PURCHASE_ORDER_SUBMITTED",String(partner._id),String(order._id),req,{orderRef:order.orderRef});
  res.json({order});
}));
router.post("/purchase-orders/:orderId/approve", route(async(req,res)=>{
  const {partner,member,userId}=await context(req,"business.purchase_orders.approve");
  const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  if(!elevated)throw AppError.forbidden("An organization owner or administrator must approve purchase orders");
  const order:any=await BusinessPurchaseOrder.findOne({_id:oid(req.params.orderId),organizationId:partner._id,status:"submitted"});
  if(!order)throw AppError.notFound("Submitted purchase order not found");
  if(String(order.createdBy)===userId)throw AppError.forbidden("Maker-checker: the creator cannot approve their own purchase order");
  order.status="approved";order.approvedBy=userId;order.approvedAt=new Date();await order.save();
  await audit(userId,"PURCHASE_ORDER_APPROVED",String(partner._id),String(order._id),req,{orderRef:order.orderRef});
  res.json({order});
}));
router.post("/purchase-orders/:orderId/mark-sent", route(async(req,res)=>{
  const {partner,member,userId}=await context(req,"business.purchase_orders.manage");
  const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  if(!elevated)throw AppError.forbidden("Purchase order dispatch is restricted to organization administrators");
  const order:any=await BusinessPurchaseOrder.findOneAndUpdate({_id:oid(req.params.orderId),organizationId:partner._id,status:"approved"},{$set:{status:"sent",sentAt:new Date()}},{new:true});
  if(!order)throw new AppError("Only an approved purchase order can be marked as sent",409,"PURCHASE_ORDER_CONFLICT");
  await audit(userId,"PURCHASE_ORDER_MARKED_SENT",String(partner._id),String(order._id),req,{orderRef:order.orderRef,externalConfirmation:false});
  res.json({order,notice:"Recorded as sent by staff; no supplier acknowledgement is implied."});
}));
router.post("/purchase-orders/:orderId/receive", route(async(req,res)=>{
  const {partner,member,userId}=await context(req,"business.purchase_orders.receive");
  const input=z.object({idempotencyKey:z.string().min(8).max(120),lines:z.array(z.object({itemId:z.string(),quantity:z.number().int().min(1).max(1000000),rejectedQuantity:z.number().int().min(0).max(1000000).default(0),note:z.string().max(300).optional()})).min(1).max(100)}).parse(req.body);
  const order:any=await BusinessPurchaseOrder.findOne(applyBranchScope({_id:oid(req.params.orderId),organizationId:partner._id},member,req));
  if(!order)throw AppError.notFound("Purchase order not found");
  const receiptHash=createHash("sha256").update(JSON.stringify(input.lines)).digest("hex");
  const priorReceipt=order.receipts?.find((r:any)=>r.idempotencyKey===input.idempotencyKey);
  if(priorReceipt){
    if(priorReceipt.requestHash!==receiptHash)throw new AppError("Receipt idempotency key was reused with different contents",409,"IDEMPOTENCY_KEY_CONFLICT");
    res.json({order,duplicate:true});return;
  }
  if(!["approved","sent","partially_received"].includes(order.status))throw new AppError("Purchase order is not open for receiving",409,"PURCHASE_ORDER_NOT_RECEIVABLE");
  const session=await mongoose.startSession();let updated:any;
  try{
    await session.withTransaction(async()=>{
      const current:any=await BusinessPurchaseOrder.findOne({_id:order._id,organizationId:partner._id,status:{$in:["approved","sent","partially_received"]}}).session(session);
      if(!current)throw new AppError("Purchase order is no longer receivable",409,"PURCHASE_ORDER_CONFLICT");
      for(const line of input.lines){
        const poLine:any=current.lines.find((x:any)=>String(x.itemId)===line.itemId);
        if(!poLine)throw AppError.badRequest("Receipt contains an item not on this purchase order");
        if(line.quantity+line.rejectedQuantity>poLine.quantity-poLine.receivedQuantity)throw new AppError("Receipt exceeds outstanding purchase order quantity",409,"RECEIPT_EXCEEDS_ORDER");
        if(line.quantity>0){
          const item:any=await BusinessInventoryItem.findOneAndUpdate({_id:poLine.itemId,organizationId:partner._id,branchId:current.branchId,active:true},{$inc:{quantity:line.quantity}},{new:true,session});
          if(!item)throw AppError.notFound("Receiving inventory item not found");
          await BusinessStockMovement.create([{organizationId:partner._id,branchId:current.branchId,itemId:item._id,movementRef:ref("MOV"),idempotencyKey:`po:${current._id}:${input.idempotencyKey}:${line.itemId}`,type:"received",delta:line.quantity,balanceAfter:item.quantity,reason:`Purchase order ${current.orderRef} receipt`,relatedReference:current.orderRef,actorId:userId}],{session});
        }
        poLine.receivedQuantity+=line.quantity+line.rejectedQuantity;
      }
      current.receipts.push({receiptRef:ref("RCV"),idempotencyKey:input.idempotencyKey,requestHash:receiptHash,lines:input.lines,receivedBy:userId,receivedAt:new Date()});
      const allReceived=current.lines.every((x:any)=>x.receivedQuantity>=x.quantity);
      const anyReceived=current.lines.some((x:any)=>x.receivedQuantity>0);
      current.status=allReceived?"received":anyReceived?"partially_received":current.status;
      await current.save({session});updated=current;
    });
  }finally{await session.endSession();}
  await audit(userId,"PURCHASE_ORDER_RECEIVED",String(partner._id),String(updated._id),req,{orderRef:updated.orderRef,idempotencyKey:input.idempotencyKey});
  res.json({order:updated});
}));
router.post("/stock-transfers", route(async(req,res)=>{
  const {partner,member,userId}=await context(req,"business.stock_transfers.create");
  const input=z.object({sourceBranchId:z.string(),destinationBranchId:z.string(),idempotencyKey:z.string().min(8).max(120),lines:z.array(z.object({itemId:z.string(),quantity:z.number().int().min(1).max(1000000)})).min(1).max(100)}).parse(req.body);
  if(input.sourceBranchId===input.destinationBranchId)throw AppError.badRequest("Source and destination branches must differ");
  const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  if(!elevated&&(!(member?.branchIds||[]).some((x:any)=>String(x)===input.sourceBranchId)||!(member?.branchIds||[]).some((x:any)=>String(x)===input.destinationBranchId)))throw AppError.forbidden("Both branches must be within your assigned scope");
  const [source,destination]:any[]=await Promise.all([InstitutionalBranch.findOne({_id:oid(input.sourceBranchId),organizationId:partner._id,status:"active"}).lean(),InstitutionalBranch.findOne({_id:oid(input.destinationBranchId),organizationId:partner._id,status:"active"}).lean()]);
  if(!source||!destination)throw AppError.notFound("Active source and destination branches are required");
  const lines:any[]=[];
  for(const line of input.lines){
    const item:any=await BusinessInventoryItem.findOne({_id:oid(line.itemId),organizationId:partner._id,branchId:source._id,active:true}).select("_id sku name").lean();
    if(!item)throw AppError.notFound("Source inventory item not found");
    lines.push({sourceItemId:item._id,sku:item.sku,name:item.name,quantity:line.quantity,receivedQuantity:0});
  }
  const requestHash=createHash("sha256").update(JSON.stringify({sourceBranchId:input.sourceBranchId,destinationBranchId:input.destinationBranchId,lines:input.lines})).digest("hex");
  const priorTransfer:any=await BusinessStockTransfer.findOne({organizationId:partner._id,idempotencyKey:input.idempotencyKey}).lean();
  if(priorTransfer){
    if(priorTransfer.requestHash!==requestHash)throw new AppError("Transfer idempotency key was reused with different contents",409,"IDEMPOTENCY_KEY_CONFLICT");
    res.json({transfer:priorTransfer,duplicate:true});return;
  }
  const transfer=await BusinessStockTransfer.create({organizationId:partner._id,transferRef:ref("TRF"),sourceBranchId:source._id,destinationBranchId:destination._id,lines,status:"draft",createdBy:userId,idempotencyKey:input.idempotencyKey,requestHash});
  await audit(userId,"STOCK_TRANSFER_CREATED",String(partner._id),String(transfer._id),req,{transferRef:transfer.transferRef});
  res.status(201).json({transfer});
}));
router.post("/stock-transfers/:transferId/submit", route(async(req,res)=>{
  const {partner,member,userId}=await context(req,"business.stock_transfers.create");
  const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  const filter:any={_id:oid(req.params.transferId),organizationId:partner._id,status:"draft"};
  if(!elevated)filter.$or=[{sourceBranchId:{$in:member?.branchIds||[]}},{destinationBranchId:{$in:member?.branchIds||[]}}];
  const transfer:any=await BusinessStockTransfer.findOneAndUpdate(filter,{$set:{status:"submitted"}},{new:true});
  if(!transfer)throw new AppError("Transfer draft not found or outside branch scope",404,"TRANSFER_NOT_FOUND");
  await audit(userId,"STOCK_TRANSFER_SUBMITTED",String(partner._id),String(transfer._id),req,{transferRef:transfer.transferRef});
  res.json({transfer});
}));
router.post("/stock-transfers/:transferId/approve", route(async(req,res)=>{
  const {partner,member,userId}=await context(req,"business.stock_transfers.approve");
  const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  if(!elevated)throw AppError.forbidden("Organization administrator approval is required");
  const transfer:any=await BusinessStockTransfer.findOne({_id:oid(req.params.transferId),organizationId:partner._id,status:"submitted"});
  if(!transfer)throw AppError.notFound("Submitted transfer not found");
  if(String(transfer.createdBy)===userId)throw AppError.forbidden("Maker-checker: creator cannot approve their own transfer");
  transfer.status="approved";transfer.approvedBy=userId;await transfer.save();
  await audit(userId,"STOCK_TRANSFER_APPROVED",String(partner._id),String(transfer._id),req,{transferRef:transfer.transferRef});
  res.json({transfer});
}));
router.post("/stock-transfers/:transferId/dispatch", route(async(req,res)=>{
  const {partner,member,userId}=await context(req,"business.stock_transfers.dispatch");
  const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  if(!elevated)throw AppError.forbidden("Organization administrator dispatch is required");
  const session=await mongoose.startSession();let transfer:any;
  try{await session.withTransaction(async()=>{
    transfer=await BusinessStockTransfer.findOne({_id:oid(req.params.transferId),organizationId:partner._id,status:"approved"}).session(session);
    if(!transfer)throw new AppError("Only approved transfers can be dispatched");
    for(const line of transfer.lines){
      const item:any=await BusinessInventoryItem.findOneAndUpdate({_id:line.sourceItemId,organizationId:partner._id,branchId:transfer.sourceBranchId,quantity:{$gte:line.quantity},active:true},{$inc:{quantity:-line.quantity,inTransitQuantity:line.quantity}},{new:true,session});
      if(!item)throw new AppError("Insufficient source stock; transfer was not dispatched",409,"INSUFFICIENT_STOCK");
      await BusinessStockMovement.create([{organizationId:partner._id,branchId:transfer.sourceBranchId,itemId:item._id,movementRef:ref("MOV"),idempotencyKey:`transfer:${transfer._id}:out:${String(line._id)}`,type:"transfer_out",delta:-line.quantity,balanceAfter:item.quantity,reason:`Transfer ${transfer.transferRef} dispatched`,relatedReference:transfer.transferRef,actorId:userId}],{session});
    }
    transfer.status="in_transit";transfer.dispatchedBy=userId;transfer.dispatchedAt=new Date();await transfer.save({session});
  });}finally{await session.endSession();}
  await audit(userId,"STOCK_TRANSFER_DISPATCHED",String(partner._id),String(transfer._id),req,{transferRef:transfer.transferRef});
  res.json({transfer});
}));
router.post("/stock-transfers/:transferId/receive", route(async(req,res)=>{
  const {partner,member,userId}=await context(req,"business.stock_transfers.receive");
  const input=z.object({idempotencyKey:z.string().min(8).max(120),lines:z.array(z.object({sourceItemId:z.string(),quantity:z.number().int().min(1).max(1000000)})).min(1).max(100)}).parse(req.body);
  const receiptHash=createHash("sha256").update(JSON.stringify(input.lines)).digest("hex");
  const session=await mongoose.startSession();let transfer:any;
  try{await session.withTransaction(async()=>{
    transfer=await BusinessStockTransfer.findOne({_id:oid(req.params.transferId),organizationId:partner._id}).session(session);
    if(!transfer)throw AppError.notFound("Transfer not found");
    const priorReceipt=(transfer.receiptRequests||[]).find((x:any)=>x.idempotencyKey===input.idempotencyKey);
    if(priorReceipt){
      if(priorReceipt.requestHash!==receiptHash)throw new AppError("Transfer receipt idempotency key was reused with different contents",409,"IDEMPOTENCY_KEY_CONFLICT");
      return;
    }
    if(!["in_transit","partially_received"].includes(transfer.status))throw new AppError("Transfer is not open for receiving",409,"TRANSFER_NOT_RECEIVABLE");
    const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
    if(!elevated&&!(member?.branchIds||[]).some((x:any)=>String(x)===String(transfer.destinationBranchId)))throw AppError.forbidden("Destination branch is outside your scope");
    for(const receipt of input.lines){
      const line:any=transfer.lines.find((x:any)=>String(x.sourceItemId)===receipt.sourceItemId);
      if(!line||receipt.quantity>line.quantity-line.receivedQuantity)throw new AppError("Receipt exceeds the dispatched outstanding quantity",409,"TRANSFER_RECEIPT_EXCEEDS_DISPATCH");
      const transitSource:any=await BusinessInventoryItem.findOneAndUpdate({_id:line.sourceItemId,organizationId:partner._id,branchId:transfer.sourceBranchId,inTransitQuantity:{$gte:receipt.quantity}},{ $inc:{inTransitQuantity:-receipt.quantity}},{new:true,session});
      if(!transitSource)throw new AppError("In-transit stock balance is inconsistent",409,"TRANSFER_TRANSIT_BALANCE_CONFLICT");
      let destinationItem:any=await BusinessInventoryItem.findOne({organizationId:partner._id,branchId:transfer.destinationBranchId,sku:line.sku,active:true}).session(session);
      if(!destinationItem)throw new AppError(`Create destination inventory item for SKU ${line.sku} before receiving`);
      destinationItem=await BusinessInventoryItem.findOneAndUpdate({_id:destinationItem._id},{$inc:{quantity:receipt.quantity}},{new:true,session});
      await BusinessStockMovement.create([{organizationId:partner._id,branchId:transfer.destinationBranchId,itemId:destinationItem._id,movementRef:ref("MOV"),idempotencyKey:`transfer:${transfer._id}:in:${String(line._id)}:${line.receivedQuantity}`,type:"transfer_in",delta:receipt.quantity,balanceAfter:destinationItem.quantity,reason:`Transfer ${transfer.transferRef} received`,relatedReference:transfer.transferRef,actorId:userId}],{session});
      line.receivedQuantity+=receipt.quantity;line.destinationItemId=destinationItem._id;
    }
    transfer.receiptRequests.push({idempotencyKey:input.idempotencyKey,requestHash:receiptHash,receivedBy:userId,receivedAt:new Date()});
    transfer.status=transfer.lines.every((x:any)=>x.receivedQuantity===x.quantity)?"received":"partially_received";
    if(transfer.status==="received"){transfer.receivedBy=userId;transfer.receivedAt=new Date();}
    await transfer.save({session});
  });}finally{await session.endSession();}
  await audit(userId,"STOCK_TRANSFER_RECEIVED",String(partner._id),String(transfer._id),req,{transferRef:transfer.transferRef});
  res.json({transfer});
}));
router.get("/stock-transfers", route(async(req,res)=>{
  const {partner,member}=await context(req,"business.stock_transfers.read",false);
  const elevated=["owner","institution_admin"].includes(String(member?.role||""))||["admin","super_admin"].includes(String(req.user?.role||""));
  const filter:any={organizationId:partner._id};
  if(!elevated)filter.$or=[{sourceBranchId:{$in:member?.branchIds||[]}},{destinationBranchId:{$in:member?.branchIds||[]}}];
  const transfers=await BusinessStockTransfer.find(filter).sort({createdAt:-1}).limit(200).lean();
  res.json({transfers});
}));

export default router;
