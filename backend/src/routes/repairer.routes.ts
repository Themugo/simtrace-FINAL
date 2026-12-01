import { Router, RequestHandler, Response, NextFunction } from 'express';
import { randomBytes, createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { requirePersistedAccount } from '../middleware/persistedAccount.middleware.js';
import { InstitutionalPartner, InstitutionalMember } from '../models/institutional.model.js';
import { InstitutionalBranch } from '../models/businessCommercial.model.js';
import { RepairJob } from '../models/repairJob.model.js';
import { BusinessInspection } from '../models/businessInspection.model.js';
import { Device } from '../models/device.model.js';
import { DeviceEvidence } from '../models/deviceEvidence.model.js';
import { DeviceIdentifierObservation } from '../models/deviceIdentifierObservation.model.js';
import { RepairerWarningPresentation, RepairerWarningAcknowledgment, RepairerVerificationReceipt } from '../models/repairerVerificationRecord.model.js';
import { aggregateDeviceHistory } from '../services/deviceHistory.service.js';
import { hashDeviceIdentifier, hashTypedDeviceIdentifier, maskDeviceIdentifier, normalizeDeviceIdentifier, isValidDeviceIdentifier } from '../services/deviceIdentifier.service.js';
import { AuditLog } from '../models/auditLog.model.js';
import { enqueueNotification } from '../services/notification.service.js';
import { AppError } from '../utils/AppError.js';
import { createWriteStream } from 'node:fs';
import { mkdir, stat, readFile } from 'node:fs/promises';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { createHash } from 'node:crypto';
import { RepairerReportArtifact } from '../models/repairerReport.model.js';

const router = Router();
router.use(authenticate, requirePersistedAccount);
type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
const route = (fn: Handler): RequestHandler => (req, res, next) => { void fn(req as AuthenticatedRequest, res, next).catch(next); };
const actor = (req: AuthenticatedRequest) => { if (!req.user?.id) throw AppError.unauthorized(); return String(req.user.id); };
const id = (value: string) => { if (!Types.ObjectId.isValid(value)) throw AppError.notFound('Repair record not found'); return new Types.ObjectId(value); };
const reference = () => `SR-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomBytes(3).toString('hex').toUpperCase()}`;
const transitions: Record<string, string[]> = {
  received: ['intake_completed', 'cancelled'], intake_completed: ['inspection_pending', 'diagnosis_in_progress', 'cancelled'], inspection_pending: ['diagnosis_in_progress', 'on_hold'], diagnosis_in_progress: ['diagnosis_completed', 'on_hold', 'unrepairable'], diagnosis_completed: ['quotation_pending', 'awaiting_customer_approval'], quotation_pending: ['awaiting_customer_approval'], awaiting_customer_approval: ['approved', 'rejected', 'on_hold'], approved: ['awaiting_parts', 'repair_in_progress', 'cancelled'], awaiting_parts: ['repair_in_progress', 'on_hold', 'cancelled'], repair_in_progress: ['quality_check', 'on_hold', 'unrepairable'], quality_check: ['completed', 'repair_in_progress'], completed: ['ready_for_collection'], ready_for_collection: ['collected', 'disputed'], on_hold: ['diagnosis_in_progress', 'awaiting_customer_approval', 'awaiting_parts', 'repair_in_progress', 'cancelled'], rejected: [], cancelled: [], unrepairable: ['ready_for_collection'], disputed: ['ready_for_collection', 'on_hold'], collected: []
};
async function context(req: AuthenticatedRequest, permission: string, allowPending = false) {
  const organizationId = String(req.headers['x-simtrace-organization-id'] || req.query.organizationId || req.body?.organizationId || '');
  if (!Types.ObjectId.isValid(organizationId)) throw AppError.badRequest('Select a repair-centre organization');
  const partner: any = await InstitutionalPartner.findById(organizationId).lean();
  if (!partner || partner.category !== 'repair_center') throw AppError.notFound('Repair centre not found');
  const userId = actor(req);
  const member: any = await InstitutionalMember.findOne({ partnerId: partner._id, userId, status: 'active' }).lean();
  const admin = ['admin', 'super_admin'].includes(String(req.user?.role || ''));
  if (!member && !admin) throw AppError.forbidden('Active repair-centre membership required');
  if (!allowPending && !(partner.status === 'active' && partner.verificationStatus === 'verified' && partner.verificationExpiresAt && new Date(partner.verificationExpiresAt) > new Date())) throw AppError.forbidden('Repair centre must be verified and active before repair operations are enabled');
  const elevated = ['owner', 'institution_admin'].includes(String(member?.role || '')) || admin;
  if (!elevated && !member?.permissions?.includes(permission)) throw AppError.forbidden(`Permission ${permission} is required`);
  return { partner, member, userId, elevated };
}
function scope(filter: any, member: any, elevated: boolean) { if (!elevated) filter.branchId = { $in: Array.isArray(member?.branchIds) ? member.branchIds : [] }; return filter; }
async function audit(req: AuthenticatedRequest, action: string, organizationId: string, resourceId: string, metadata: Record<string, unknown> = {}) { await AuditLog.create({ userId: actor(req), action: `REPAIRER_${action}`, resource: 'repair_job', resourceId, ipAddress: req.ip, deviceInfo: req.get('user-agent')?.slice(0,250), metadata: { organizationId, ...metadata } }); }

function roleForHistory(member: any, elevated: boolean): 'repair_technician'|'repair_manager' {
  return elevated || ['owner','institution_admin','manager','branch_manager'].includes(String(member?.role || '')) ? 'repair_manager' : 'repair_technician';
}
function stableDigest(value: unknown) { return createHash('sha256').update(JSON.stringify(value)).digest('hex'); }

router.post('/identifier-observations', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.create');
  const input = z.object({ identifierType: z.enum(['imei1','imei2','serial_number','eid','meid','manufacturer_id']), value: z.string().trim().min(4).max(120), captureMethod: z.enum(['manual_entry','camera_barcode','camera_qr','ocr_candidate','customer_supplied','authorized_oem_diagnostic','authorized_provider_response']).default('manual_entry'), captureSource: z.string().max(120).optional(), branchId: z.string().optional(), repairJobId: z.string().optional(), inspectionId: z.string().optional(), brand: z.string().max(100).optional(), model: z.string().max(120).optional(), ocrConfidence: z.number().min(0).max(1).optional(), operatorConfirmed: z.boolean().default(false), idempotencyKey: z.string().min(8).max(120) }).parse(req.body);
  if (!elevated && !input.branchId) throw AppError.badRequest('A branch assigned to your account is required for identifier capture');
  if (input.branchId && !elevated && !member?.branchIds?.some((b: any) => String(b) === input.branchId)) throw AppError.forbidden('Branch is outside your access scope');
  if (input.branchId && !await InstitutionalBranch.findOne({ _id: id(input.branchId), organizationId: partner._id, status: 'active' }).select('_id').lean()) throw AppError.badRequest('Selected branch is unavailable');
  if (input.repairJobId && !await RepairJob.findOne(scope({ _id: id(input.repairJobId), organizationId: partner._id }, member, elevated)).select('_id').lean()) throw AppError.notFound('Repair record not found');
  const normalized = normalizeDeviceIdentifier(input.value).toUpperCase();
  const valid = input.identifierType.startsWith('imei') ? isValidDeviceIdentifier(normalized) : input.identifierType === 'eid' ? /^\d{32}$/.test(normalized) : input.identifierType === 'meid' ? /^[0-9A-F]{14}$/.test(normalized) : input.identifierType === 'serial_number' ? /^[A-Z0-9._-]{4,120}$/.test(normalized) : /^[A-Z0-9._-]{4,120}$/.test(normalized);
  if (!valid) throw AppError.badRequest('Identifier format is invalid for the selected type');
  if (input.captureMethod === 'ocr_candidate' && !input.operatorConfirmed) throw AppError.badRequest('OCR candidates must be confirmed by the operator before they can be recorded as confirmed observations');
  const hash = hashTypedDeviceIdentifier(input.identifierType, normalized);
  const legacyHash = input.identifierType.startsWith('imei') ? hashDeviceIdentifier(normalized) : undefined;
  let matched: any = legacyHash ? await Device.findOne({ $or: [{ imeiHash: legacyHash }, { imei: normalized }] }).select('_id').lean() : null;
  if (!matched && input.identifierType === 'serial_number') matched = await Device.findOne({ serialNumber: normalized }).select('_id').lean();
  const priorLinks: any[] = await DeviceIdentifierObservation.find({ identifierType: input.identifierType, identifierHash: hash, deviceId: { $ne: null } }).distinct('deviceId');
  const priorIds = [...new Set(priorLinks.map((x: any) => String(x)))];
  if (!matched && priorIds.length === 1) matched = await Device.findById(priorIds[0]).select('_id').lean();
  const conflicting = priorIds.filter(x => !matched || x !== String(matched._id));
  if (priorIds.length > 1) conflicting.push(...priorIds);
  const observation: any = await DeviceIdentifierObservation.findOneAndUpdate({ organizationId: partner._id, idempotencyKey: input.idempotencyKey }, { $setOnInsert: { observationRef: reference().replace('SR-','OBS-'), deviceId: conflicting.length ? undefined : matched?._id, identifierType: input.identifierType, identifierHash: hash, maskedValue: maskDeviceIdentifier(normalized), captureMethod: input.captureMethod, captureSource: input.captureSource, actorId: userId, organizationId: partner._id, branchId: input.branchId || null, repairJobId: input.repairJobId ? id(input.repairJobId) : undefined, inspectionId: input.inspectionId ? id(input.inspectionId) : undefined, brand: input.brand, model: input.model, capturedAt: new Date(), validation: 'valid', verificationStatus: conflicting.length ? 'conflict' : matched ? 'matched' : 'unresolved', ocrConfidence: input.ocrConfidence, operatorConfirmed: input.operatorConfirmed, conflictDeviceIds: conflicting, idempotencyKey: input.idempotencyKey } }, { upsert: true, new: true });
  if (input.repairJobId) await RepairJob.updateOne(scope({ _id: id(input.repairJobId), organizationId: partner._id }, member, elevated), { $addToSet: { identifierObservationIds: observation._id }, ...(matched && !conflicting.length ? { $set: { canonicalDeviceId: matched._id, identityResolution: 'resolved' } } : {}) });
  await audit(req, 'IDENTIFIER_OBSERVED', String(partner._id), String(observation._id), { identifierType: input.identifierType, verificationStatus: observation.verificationStatus });
  res.status(201).json({ observation: { observationRef: observation.observationRef, _id: observation._id, deviceId: observation.deviceId, identifierType: observation.identifierType, maskedValue: observation.maskedValue, captureMethod: observation.captureMethod, validation: observation.validation, verificationStatus: observation.verificationStatus, operatorConfirmed: observation.operatorConfirmed }, identity: conflicting.length ? 'conflict' : matched ? 'resolved' : 'unresolved' });
}));

router.post('/identifier-observations/:observationId/review', route(async (req, res) => {
  if (!['admin','super_admin'].includes(String(req.user?.role || ''))) throw AppError.forbidden('Platform reviewer authorization is required to resolve an identifier conflict');
  const { partner, userId } = await context(req, 'repair.jobs.update', true);
  const input = z.object({ decision: z.enum(['linked','left_unresolved','rejected']), deviceId: z.string().optional(), note: z.string().min(3).max(1000) }).parse(req.body);
  const observation: any = await DeviceIdentifierObservation.findOne({ _id: id(req.params.observationId), organizationId: partner._id });
  if (!observation) throw AppError.notFound('Identifier observation not found');
  if (input.decision === 'linked') {
    if (!input.deviceId) throw AppError.badRequest('A canonical Device ID is required for a link decision');
    const target: any = await Device.findById(id(input.deviceId)).select('_id').lean();
    if (!target) throw AppError.notFound('Canonical device not found');
    const other: any = await DeviceIdentifierObservation.findOne({ identifierType: observation.identifierType, identifierHash: observation.identifierHash, deviceId: { $exists: true, $ne: target._id }, _id: { $ne: observation._id } }).select('_id').lean();
    if (other) throw new AppError('The identifier remains linked to another device. A reviewer must resolve the other record before linking; automatic merge is prohibited.', 409, 'IDENTIFIER_LINK_CONFLICT');
    observation.deviceId = target._id; observation.verificationStatus = 'matched';
  } else if (input.decision === 'rejected') { observation.verificationStatus = 'conflict'; }
  else { observation.deviceId = undefined; observation.verificationStatus = 'unresolved'; }
  observation.reviewedBy = userId; observation.reviewedAt = new Date(); observation.reviewDecision = input.decision; observation.reviewNote = input.note;
  await observation.save();
  if (observation.repairJobId) {
    const related: any[] = await DeviceIdentifierObservation.find({ repairJobId: observation.repairJobId, organizationId: partner._id }).select('deviceId verificationStatus').lean();
    const linkedIds = [...new Set(related.map(x => x.deviceId ? String(x.deviceId) : '').filter(Boolean))];
    const unresolved = related.some(x => ['conflict','unresolved'].includes(String(x.verificationStatus)));
    const resolution = unresolved || linkedIds.length > 1 ? 'conflict' : linkedIds.length === 1 ? 'resolved' : 'unresolved';
    await RepairJob.updateOne({ _id: observation.repairJobId, organizationId: partner._id }, { $set: { identityResolution: resolution, ...(resolution === 'resolved' ? { canonicalDeviceId: linkedIds[0] } : {}) }, ...(resolution === 'resolved' ? {} : { $unset: { canonicalDeviceId: 1 } }) });
  }
  await audit(req, 'IDENTIFIER_CONFLICT_REVIEWED', String(partner._id), String(observation._id), { decision: input.decision, deviceId: input.deviceId });
  res.json({ observation: { id: String(observation._id), observationRef: observation.observationRef, deviceId: observation.deviceId, verificationStatus: observation.verificationStatus, reviewedAt: observation.reviewedAt, reviewDecision: observation.reviewDecision } });
}));

router.get('/devices/:deviceId/history', route(async (req, res) => {
  const { partner, member, elevated } = await context(req, 'repair.jobs.read');
  const result = await aggregateDeviceHistory(req.params.deviceId, { role: roleForHistory(member, elevated), organizationId: String(partner._id), branchIds: elevated ? undefined : (member?.branchIds || []).map((b: any) => String(b)), limit: Number(req.query.limit || 50), before: req.query.before ? String(req.query.before) : undefined });
  if (!result) throw AppError.notFound('Device record not found');
  res.json(result);
}));

router.post('/inspections/:inspectionId/warning-presented', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.update');
  const input = z.object({ idempotencyKey: z.string().min(8).max(120) }).parse(req.body);
  const inspection: any = await BusinessInspection.findOne(scope({ _id: id(req.params.inspectionId), organizationId: partner._id }, member, elevated)).lean();
  if (!inspection?.verification) throw AppError.notFound('Verified inspection not found');
  const presentation: any = await RepairerWarningPresentation.findOneAndUpdate({ organizationId: partner._id, inspectionId: inspection._id, staffId: userId }, { $setOnInsert: { organizationId: partner._id, inspectionId: inspection._id, branchId: inspection.branchId, staffId: userId, presentedAt: new Date(), warningVersion: '1.0', sourceResult: inspection.verification.result, idempotencyKey: input.idempotencyKey } }, { upsert: true, new: true });
  await audit(req, 'WARNING_PRESENTED', String(partner._id), String(presentation._id), { inspectionRef: inspection.inspectionRef });
  res.status(201).json({ presentation: { id: presentation._id, presentedAt: presentation.presentedAt, staffId: presentation.staffId } });
}));

router.post('/inspections/:inspectionId/acknowledgments', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.update');
  const input = z.object({ decision: z.enum(['ACKNOWLEDGED','PAUSED_WORK','ESCALATED_FOR_REVIEW','CONTINUED_UNDER_AUTHORIZED_POLICY','DECLINED_DEVICE']), reason: z.string().max(1000).optional(), displayedAt: z.string().datetime(), idempotencyKey: z.string().min(8).max(120), repairJobId: z.string().optional() }).parse(req.body);
  const inspection: any = await BusinessInspection.findOne(scope({ _id: id(req.params.inspectionId), organizationId: partner._id }, member, elevated)).lean();
  if (!inspection?.verification) throw AppError.notFound('Completed inspection result not found');
  const displayedAt = new Date(input.displayedAt); const checkedAt = new Date(inspection.verification.checkedAt);
  const presentation: any = await RepairerWarningPresentation.findOne({ organizationId: partner._id, inspectionId: inspection._id, staffId: userId }).lean();
  if (!presentation) throw AppError.forbidden('This staff member must first record that the warning was presented');
  if (displayedAt < checkedAt || displayedAt > new Date() || displayedAt < new Date(presentation.presentedAt)) throw AppError.badRequest('Acknowledgment time must follow the recorded warning presentation');
  let job: any = null;
  if (input.repairJobId) { job = await RepairJob.findOne(scope({ _id: id(input.repairJobId), organizationId: partner._id }, member, elevated)); if (!job || String(job.branchId || '') !== String(inspection.branchId || '')) throw AppError.forbidden('Repair job and inspection must belong to the same organization and branch'); }
  const warningCategory = inspection.verification.result;
  const warningContent = String(inspection.verification.message || 'Review this verification result and its limitations.');
  const ack: any = await RepairerWarningAcknowledgment.findOneAndUpdate({ organizationId: partner._id, idempotencyKey: input.idempotencyKey }, { $setOnInsert: { inspectionId: inspection._id, deviceId: inspection.matchedDeviceId, repairJobId: job?._id, organizationId: partner._id, branchId: inspection.branchId, staffId: userId, warningCategory, warningVersion: '1.0', warningContent, sourceResult: warningCategory, displayedAt, acknowledgedAt: new Date(), decision: input.decision, reason: input.reason, idempotencyKey: input.idempotencyKey } }, { upsert: true, new: true });
  if (String(ack.staffId) !== userId) throw AppError.forbidden('A different staff member already acknowledged this warning');
  await audit(req, 'WARNING_ACKNOWLEDGED', String(partner._id), String(ack._id), { inspectionRef: inspection.inspectionRef, decision: input.decision });
  res.status(201).json({ acknowledgment: ack });
}));

router.post('/inspections/:inspectionId/receipt', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.read');
  const inspection: any = await BusinessInspection.findOne(scope({ _id: id(req.params.inspectionId), organizationId: partner._id }, member, elevated)).lean();
  if (!inspection?.verification) throw AppError.notFound('Verified inspection not found');
  const input = z.object({ repairJobId: z.string().optional(), acknowledgmentId: z.string().optional(), identifierType: z.string().optional(), captureMethod: z.string().optional() }).parse(req.body || {});
  const job = input.repairJobId ? await RepairJob.findOne(scope({ _id: id(input.repairJobId), organizationId: partner._id }, member, elevated)).select('_id branchId').lean() : null;
  if (input.repairJobId && (!job || String((job as any).branchId || '') !== String(inspection.branchId || ''))) throw AppError.forbidden('Repair job is outside this inspection scope');
  const ack = input.acknowledgmentId ? await RepairerWarningAcknowledgment.findOne({ _id: id(input.acknowledgmentId), organizationId: partner._id, inspectionId: inspection._id, staffId: userId }).lean() : null;
  if (input.acknowledgmentId && !ack) throw AppError.forbidden('Acknowledgment is not available to this staff member');
  const receiptRef = `VR-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomBytes(4).toString('hex').toUpperCase()}`;
  const payload = { receiptRef, inspectionId: inspection._id, deviceId: inspection.matchedDeviceId, repairJobId: job?._id, organizationId: partner._id, branchId: inspection.branchId, staffId: userId, maskedIdentifier: inspection.maskedImei, identifierType: input.identifierType || 'imei1', captureMethod: input.captureMethod || 'manual_entry', inspectedAt: inspection.verification.checkedAt, result: inspection.verification.result, sourceCoverage: inspection.sourceCoverage || ['simtrace_internal'], incidentReference: (inspection.incidentSnapshot || [])[0]?.reportRef, limitations: ['SIMTRACE internal records only; not universal registry clearance.', 'A mismatch or report is not proof of criminal activity.'], acknowledgmentId: ack?._id, version: 1 };
  const digest = stableDigest(payload);
  const receipt: any = await RepairerVerificationReceipt.findOneAndUpdate({ organizationId: partner._id, inspectionId: inspection._id }, { $setOnInsert: { ...payload, integrityDigest: digest } }, { upsert: true, new: true });
  await audit(req, 'VERIFICATION_RECEIPT_ISSUED', String(partner._id), String(receipt._id), { receiptRef: receipt.receiptRef, inspectionRef: inspection.inspectionRef });
  res.status(201).json({ receipt });
}));

router.get('/receipts/:receiptId', route(async (req, res) => {
  const { partner, member, elevated } = await context(req, 'repair.jobs.read');
  const filter: any = { _id: id(req.params.receiptId), organizationId: partner._id };
  if (!elevated) filter.branchId = { $in: Array.isArray(member?.branchIds) ? member.branchIds : [] };
  const receipt: any = await RepairerVerificationReceipt.findOne(filter).lean();
  if (!receipt) throw AppError.notFound('Verification receipt not found');
  const payload = { ...receipt }; delete payload._id; delete payload.__v; const verified = stableDigest({ receiptRef: payload.receiptRef, inspectionId: payload.inspectionId, deviceId: payload.deviceId, repairJobId: payload.repairJobId, organizationId: payload.organizationId, branchId: payload.branchId, staffId: payload.staffId, maskedIdentifier: payload.maskedIdentifier, identifierType: payload.identifierType, captureMethod: payload.captureMethod, inspectedAt: payload.inspectedAt, result: payload.result, sourceCoverage: payload.sourceCoverage, incidentReference: payload.incidentReference, limitations: payload.limitations, acknowledgmentId: payload.acknowledgmentId, version: payload.version });
  await audit(req, 'VERIFICATION_RECEIPT_ACCESSED', String(partner._id), String(receipt._id), { receiptRef: receipt.receiptRef });
  res.json({ receipt, integrity: { valid: verified === receipt.integrityDigest, algorithm: 'SHA-256' } });
}));

router.get('/branches', route(async (req, res) => {
  const { partner, member, elevated } = await context(req, 'repair.jobs.read', false);
  const filter: any = { organizationId: partner._id, status: 'active' };
  if (!elevated) filter._id = { $in: member?.branchIds || [] };
  const branches = await InstitutionalBranch.find(filter).sort({ name: 1 }).select('code name address county status').lean();
  res.json({ branches });
}));

router.post('/branches', route(async (req, res) => {
  const { partner, userId } = await context(req, 'repair.branch.manage');
  const input = z.object({ code: z.string().trim().min(2).max(30), name: z.string().trim().min(2).max(120), address: z.string().max(500).optional(), county: z.string().max(100).optional(), country: z.string().length(2).default('KE') }).parse(req.body);
  const branch = await InstitutionalBranch.create({ ...input, organizationId: partner._id, createdBy: userId });
  await audit(req, 'BRANCH_CREATED', String(partner._id), String(branch._id), { branchCode: branch.code });
  res.status(201).json({ branch });
}));

router.get('/dashboard', route(async (req, res) => {
  const { partner, member, elevated } = await context(req, 'repair.jobs.read'); const filter = scope({ organizationId: partner._id }, member, elevated);
  const [total, received, diagnosis, awaitingApproval, inProgress, quality, collection, overdue, recent] = await Promise.all([
    RepairJob.countDocuments(filter), RepairJob.countDocuments({ ...filter, status: { $in: ['received','intake_completed','inspection_pending'] } }), RepairJob.countDocuments({ ...filter, status: { $in: ['diagnosis_in_progress','diagnosis_completed','quotation_pending'] } }), RepairJob.countDocuments({ ...filter, status: 'awaiting_customer_approval' }), RepairJob.countDocuments({ ...filter, status: { $in: ['approved','awaiting_parts','repair_in_progress'] } }), RepairJob.countDocuments({ ...filter, status: 'quality_check' }), RepairJob.countDocuments({ ...filter, status: 'ready_for_collection' }), RepairJob.countDocuments({ ...filter, dueAt: { $lt: new Date() }, status: { $nin: ['collected','cancelled','rejected'] } }), RepairJob.find(filter).sort({ createdAt: -1 }).limit(8).select('-device.serialNumber -device.serialNumberHash -customer.email').lean()
  ]);
  res.json({ organization: { id: String(partner._id), name: partner.displayName || partner.legalName, verificationStatus: partner.verificationStatus, status: partner.status }, metrics: { total, received, diagnosis, awaitingApproval, inProgress, quality, collection, overdue }, recent });
}));
router.get('/repair-jobs', route(async (req, res) => {
  const { partner, member, elevated } = await context(req, 'repair.jobs.read'); const filter: any = scope({ organizationId: partner._id }, member, elevated);
  const status = String(req.query.status || ''); if (status) filter.status = status;
  const search = String(req.query.search || '').trim(); if (search) filter.$or = [{ repairRef: new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }, { 'customer.name': new RegExp(search, 'i') }, { 'customer.phone': new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }, { 'device.model': new RegExp(search, 'i') }];
  const jobs = await RepairJob.find(filter).sort({ createdAt: -1 }).limit(100).select('-device.serialNumber -device.serialNumberHash -customer.email').lean(); res.json({ jobs });
}));
router.post('/repair-jobs', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.create');
  const input = z.object({ branchId: z.string().optional(), customer: z.object({ name: z.string().trim().min(2).max(120), phone: z.string().trim().min(7).max(40), email: z.string().email().optional().or(z.literal('')), communicationPreference: z.enum(['sms','email','none']).default('sms') }), device: z.object({ type: z.enum(['phone','tablet','laptop','wearable','other']).default('phone'), brand: z.string().max(100).optional(), model: z.string().max(120).optional(), imei: z.string().max(32).optional(), imei2: z.string().max(32).optional(), eid: z.string().max(40).optional(), meid: z.string().max(40).optional(), serialNumber: z.string().max(100).optional(), captureMethod: z.enum(['manual_entry','camera_barcode','camera_qr','ocr_candidate','customer_supplied']).default('manual_entry'), condition: z.string().max(1000).optional(), accessories: z.array(z.string().max(80)).max(20).default([]), reportedFault: z.string().trim().min(3).max(2000) }), consents: z.array(z.object({ scope: z.string().min(3).max(80), accepted: z.literal(true), version: z.string().max(40).default('1.0'), method: z.literal('in_person').default('in_person') })).min(1).max(10), dueAt: z.string().datetime().optional() }).parse(req.body);
  const normalizedImei = input.device.imei?.replace(/\s/g, '');
  const normalizedImei2 = input.device.imei2?.replace(/[\s-]/g, '');
  const normalizedEid = input.device.eid?.replace(/[\s-]/g, '').toUpperCase();
  const normalizedMeid = input.device.meid?.replace(/[\s-]/g, '').toUpperCase();
  const normalizedSerial = input.device.serialNumber?.trim();
  if (normalizedImei && !isValidDeviceIdentifier(normalizedImei)) throw AppError.badRequest('Enter a valid device IMEI or leave it blank for serial-only devices');
  if (normalizedImei2 && !isValidDeviceIdentifier(normalizedImei2)) throw AppError.badRequest('Enter a valid second IMEI');
  if (normalizedEid && !/^\d{32}$/.test(normalizedEid)) throw AppError.badRequest('EID must contain 32 digits');
  if (normalizedMeid && !/^[0-9A-F]{14}$/.test(normalizedMeid)) throw AppError.badRequest('MEID must contain 14 hexadecimal characters');
  if (!normalizedImei && !normalizedImei2 && !normalizedEid && !normalizedMeid && !normalizedSerial) throw AppError.badRequest('At least one supported device identifier is required');
  if (!elevated && !input.branchId) throw AppError.badRequest('A branch assigned to your account is required for device intake');
  if (input.branchId) { const selectedBranch = await InstitutionalBranch.findOne({ _id: id(input.branchId), organizationId: partner._id, status: 'active' }).select('_id').lean(); if (!selectedBranch) throw AppError.badRequest('Selected branch is unavailable'); }
  if (!elevated && !input.branchId) throw AppError.badRequest('A branch assigned to your account is required for identifier capture');
  if (input.branchId && !elevated && !member?.branchIds?.some((branch: any) => String(branch) === input.branchId)) throw AppError.forbidden('Selected branch is outside your access scope');
  const canonicalCandidates: any[] = [];
  for (const value of [normalizedImei, normalizedImei2]) if (value) { const found: any = await Device.findOne({ $or: [{ imeiHash: hashDeviceIdentifier(value) }, { imei: value }] }).select('_id').lean(); if (found && !canonicalCandidates.some(x => String(x._id) === String(found._id))) canonicalCandidates.push(found); }
  if (normalizedSerial) { const found: any = await Device.findOne({ serialNumber: normalizedSerial }).select('_id').lean(); if (found && !canonicalCandidates.some(x => String(x._id) === String(found._id))) canonicalCandidates.push(found); }
  for (const [type, value] of [['imei1', normalizedImei], ['imei2', normalizedImei2], ['eid', normalizedEid], ['meid', normalizedMeid], ['serial_number', normalizedSerial]] as const) if (value) {
    const linkedIds: any[] = await DeviceIdentifierObservation.find({ identifierType: type, identifierHash: hashTypedDeviceIdentifier(type, value), deviceId: { $ne: null } }).distinct('deviceId');
    for (const linkedId of linkedIds) if (!canonicalCandidates.some(x => String(x._id) === String(linkedId))) canonicalCandidates.push({ _id: linkedId });
  }
  const identityConflict = canonicalCandidates.length > 1; const canonical: any = !identityConflict ? canonicalCandidates[0] : null;
  const job = await RepairJob.create({ repairRef: reference(), canonicalDeviceId: canonical?._id || null, identityResolution: identityConflict ? 'conflict' : canonical ? 'resolved' : 'unresolved', organizationId: partner._id, branchId: input.branchId || null, createdBy: userId, customer: input.customer, device: { ...input.device, imeiMasked: normalizedImei ? maskDeviceIdentifier(normalizedImei) : undefined, imei: undefined, serialNumberMasked: normalizedSerial ? maskDeviceIdentifier(normalizedSerial) : undefined, serialNumberHash: normalizedSerial ? hashTypedDeviceIdentifier('serial_number', normalizedSerial) : undefined, serialNumber: undefined }, consents: input.consents.map(c => ({ ...c, capturedBy: userId, capturedAt: new Date() })), status: 'received', dueAt: input.dueAt ? new Date(input.dueAt) : undefined, custody: [{ action: 'received', actorId: userId, condition: input.device.condition, createdAt: new Date() }], events: [{ action: 'device_received', to: 'received', actorId: userId }] });
  const observed: any[] = [];
  const identifierInputs: Array<[string, string | undefined]> = [['imei1', normalizedImei], ['imei2', normalizedImei2], ['eid', normalizedEid], ['meid', normalizedMeid], ['serial_number', normalizedSerial]];
  for (const [identifierType, value] of identifierInputs) if (value) {
    const hash = hashTypedDeviceIdentifier(identifierType, value);
    const row: any = await DeviceIdentifierObservation.create({ observationRef: reference().replace('SR-','OBS-'), deviceId: identityConflict ? undefined : canonical?._id, identifierType, identifierHash: hash, maskedValue: maskDeviceIdentifier(value), captureMethod: input.device.captureMethod, captureSource: 'repair_intake', actorId: userId, organizationId: partner._id, branchId: input.branchId || null, repairJobId: job._id, brand: input.device.brand, model: input.device.model, capturedAt: new Date(), validation: 'valid', verificationStatus: identityConflict ? 'conflict' : canonical ? 'matched' : 'unresolved', conflictDeviceIds: identityConflict ? canonicalCandidates.map(x => x._id) : [], operatorConfirmed: true, idempotencyKey: `intake:${String(job._id)}:${identifierType}` });
    observed.push(row._id);
  }
  if (observed.length) { job.identifierObservationIds = observed; await job.save(); }
  await audit(req, 'JOB_CREATED', String(partner._id), String(job._id), { repairRef: job.repairRef, identityResolution: identityConflict ? 'conflict' : canonical ? 'resolved' : 'unresolved' });
  await enqueueNotification({ eventType: 'repairer.device_received', source: 'repairer', recipients: [userId], title: 'Device intake recorded', message: `Repair ${job.repairRef} has been created.`, severity: 'info', resourceId: String(job._id), resourceUrl: `/repairer/jobs/${String(job._id)}`, idempotencyKey: `repairer-intake:${String(job._id)}` }).catch(() => undefined);
  res.status(201).json({ job: { ...job.toObject(), device: { ...job.device.toObject(), imei: undefined, serialNumberHash: undefined } } });
}));
router.post('/repair-jobs/:jobId/evidence/:evidenceId/link', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.update');
  const job: any = await RepairJob.findOne(scope({ _id: id(req.params.jobId), organizationId: partner._id }, member, elevated));
  if (!job) throw AppError.notFound('Repair record not found');
  if (!job.canonicalDeviceId) throw new AppError('Evidence can only be linked after the canonical device identity is resolved', 409, 'DEVICE_IDENTITY_UNRESOLVED');
  const evidence: any = await DeviceEvidence.findOne({ _id: id(req.params.evidenceId), deviceId: job.canonicalDeviceId, submittedBy: userId, status: 'available', malwareScanStatus: { $in: ['clean','not_configured'] } }).select('_id deviceId submittedBy sha256 evidenceType status malwareScanStatus').lean();
  if (!evidence) throw AppError.forbidden('Evidence must be available, submitted by this staff member and already linked to this canonical device');
  job.evidenceIds.addToSet(evidence._id);
  job.events.push({ action: 'evidence_linked', actorId: userId, note: `Evidence ${String(evidence._id)} linked to repair encounter` });
  await job.save();
  await audit(req, 'EVIDENCE_LINKED', String(partner._id), String(job._id), { evidenceId: String(evidence._id), evidenceType: evidence.evidenceType });
  res.json({ jobId: String(job._id), evidence: { id: String(evidence._id), evidenceType: evidence.evidenceType, sha256: evidence.sha256, status: evidence.status, malwareScanStatus: evidence.malwareScanStatus } });
}));

router.get('/repair-jobs/:jobId', route(async (req, res) => {
  const { partner, member, elevated } = await context(req, 'repair.jobs.read'); const job: any = await RepairJob.findOne(scope({ _id: id(req.params.jobId), organizationId: partner._id }, member, elevated)).select('-device.serialNumber -device.serialNumberHash -customer.email').lean(); if (!job) throw AppError.notFound('Repair record not found'); res.json({ job });
}));
router.patch('/repair-jobs/:jobId/transition', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.update'); const input = z.object({ status: z.enum(['intake_completed','inspection_pending','diagnosis_in_progress','diagnosis_completed','quotation_pending','awaiting_customer_approval','approved','awaiting_parts','repair_in_progress','quality_check','completed','ready_for_collection','collected','rejected','cancelled','on_hold','unrepairable','disputed']), note: z.string().max(2000).optional(), collectionConfirmed: z.boolean().optional() }).parse(req.body);
  const job: any = await RepairJob.findOne(scope({ _id: id(req.params.jobId), organizationId: partner._id }, member, elevated)); if (!job) throw AppError.notFound('Repair record not found');
  if (!(transitions[job.status] || []).includes(input.status)) throw new AppError(`Transition from ${job.status} to ${input.status} is not permitted`, 409, "REPAIR_STATUS_CONFLICT");
  if (input.status === 'collected' && !input.collectionConfirmed) throw AppError.badRequest('Confirm customer collection before releasing the device');
  if (input.status === 'repair_in_progress' && job.quotations?.length && !job.quotations.some((q: any) => q.status === 'approved')) throw AppError.forbidden('A customer-approved quotation is required before repair work starts');
  const previous = job.status; job.status = input.status; job.events.push({ from: previous, to: input.status, action: 'status_transition', actorId: userId, note: input.note, createdAt: new Date() });
  if (input.status === 'collected') { job.collectedAt = new Date(); job.collectionConfirmedBy = userId; job.custody.push({ action: 'released_to_customer', actorId: userId, note: input.note }); }
  await job.save(); await audit(req, 'STATUS_CHANGED', String(partner._id), String(job._id), { from: previous, to: input.status });
  res.json({ job: { ...job.toObject(), device: { ...job.device.toObject(), serialNumber: undefined, serialNumberHash: undefined } } });
}));
router.post('/repair-jobs/:jobId/device-check', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.update');
  const input = z.object({ inspectionId: z.string().regex(/^[a-f0-9]{24}$/i) }).parse(req.body);
  const job: any = await RepairJob.findOne(scope({ _id: id(req.params.jobId), organizationId: partner._id }, member, elevated));
  if (!job) throw AppError.notFound('Repair record not found');
  const inspection: any = await BusinessInspection.findOne({ _id: id(input.inspectionId), organizationId: partner._id }).select('-imeiHash -matchedDeviceId').lean();
  if (!inspection || !inspection.verification || String(inspection.branchId || '') !== String(job.branchId || '')) throw AppError.forbidden('A completed organization- and branch-scoped device inspection is required');
  job.deviceVerification = { inspectionId: inspection._id, inspectionRef: inspection.inspectionRef, result: inspection.verification.result, checkedAt: inspection.verification.checkedAt, message: inspection.verification.message, source: inspection.verification.source };
  if (inspection.matchedDeviceId && job.identityResolution !== 'conflict') {
    if (job.canonicalDeviceId && String(job.canonicalDeviceId) !== String(inspection.matchedDeviceId)) { job.canonicalDeviceId = null; job.identityResolution = 'conflict'; }
    else { job.canonicalDeviceId = inspection.matchedDeviceId; job.identityResolution = 'resolved'; }
  }
  job.events.push({ action: 'device_intelligence_checked', actorId: userId, note: `${inspection.inspectionRef}: ${inspection.verification.result}` });
  await job.save(); await audit(req, 'DEVICE_CHECK_ATTACHED', String(partner._id), String(job._id), { inspectionRef: inspection.inspectionRef, result: inspection.verification.result });
  res.json({ job: { ...job.toObject(), device: { ...job.device.toObject(), serialNumber: undefined, serialNumberHash: undefined } } });
}));

router.post('/repair-jobs/:jobId/diagnosis', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.diagnose'); const input = z.object({ findings: z.string().min(3).max(5000), customerSummary: z.string().min(3).max(2000), recommendedWork: z.string().max(2000).optional(), estimatedCompletionAt: z.string().datetime().optional() }).parse(req.body);
  const job: any = await RepairJob.findOne(scope({ _id: id(req.params.jobId), organizationId: partner._id }, member, elevated)); if (!job) throw AppError.notFound('Repair record not found'); if (!['diagnosis_in_progress','inspection_pending','intake_completed'].includes(job.status)) throw new AppError('Diagnosis cannot be updated in the current status', 409, 'REPAIR_STATUS_CONFLICT');
  job.diagnosis = { ...input, technicianId: userId, completedAt: new Date() }; job.status = 'diagnosis_completed'; job.events.push({ from: 'diagnosis_in_progress', to: 'diagnosis_completed', action: 'diagnosis_completed', actorId: userId }); await job.save(); await audit(req, 'DIAGNOSIS_SAVED', String(partner._id), String(job._id)); res.json({ job });
}));
router.post('/repair-jobs/:jobId/quotations', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.quote'); const input = z.object({ partsAmount: z.number().min(0), labourAmount: z.number().min(0), otherAmount: z.number().min(0).default(0), taxAmount: z.number().min(0).default(0), notes: z.string().max(2000).optional() }).parse(req.body);
  const job: any = await RepairJob.findOne(scope({ _id: id(req.params.jobId), organizationId: partner._id }, member, elevated)); if (!job) throw AppError.notFound('Repair record not found');
  if (!['diagnosis_completed','quotation_pending','awaiting_customer_approval'].includes(job.status)) throw new AppError('A quotation can only be issued after diagnosis is complete', 409, 'REPAIR_STATUS_CONFLICT');
  const prior = job.quotations?.[job.quotations.length - 1]; if (prior && ['draft','awaiting_customer'].includes(prior.status)) prior.status = 'superseded'; const version = (job.quotations?.length || 0) + 1; const totalAmount = Math.round((input.partsAmount + input.labourAmount + input.otherAmount + input.taxAmount) * 100) / 100;
  const previousStatus = job.status; job.quotations.push({ ...input, version, totalAmount, currency: 'KES', status: 'awaiting_customer', createdBy: userId }); job.status = 'awaiting_customer_approval'; job.events.push({ from: previousStatus, to: 'awaiting_customer_approval', action: 'quotation_issued', actorId: userId }); await job.save(); await audit(req, 'QUOTATION_ISSUED', String(partner._id), String(job._id), { version, totalAmount }); res.status(201).json({ job });
}));
router.post('/repair-jobs/:jobId/quotation-decision', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.quote'); const input = z.object({ version: z.number().int().positive(), decision: z.enum(['approved','rejected']), method: z.literal('in_person').default('in_person') }).parse(req.body);
  const job: any = await RepairJob.findOne(scope({ _id: id(req.params.jobId), organizationId: partner._id }, member, elevated)); if (!job) throw AppError.notFound('Repair record not found'); const quotation = job.quotations.find((q: any) => q.version === input.version); if (!quotation || quotation.status !== 'awaiting_customer') throw new AppError('Quotation is not awaiting a decision', 409, 'QUOTATION_STATUS_CONFLICT'); quotation.status = input.decision; quotation.decidedAt = new Date(); quotation.decisionMethod = input.method; if (input.decision === 'approved') job.status = 'approved'; else job.status = 'rejected'; job.events.push({ from: 'awaiting_customer_approval', to: job.status, action: `quotation_${input.decision}`, actorId: userId }); await job.save(); await audit(req, 'QUOTATION_DECIDED', String(partner._id), String(job._id), { version: input.version, decision: input.decision, method: 'in_person', customerAuthenticatedInPortal: false }); res.json({ job });
}));
router.post('/repair-jobs/:jobId/notes', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.update'); const input = z.object({ body: z.string().trim().min(1).max(2000), visibility: z.enum(['internal','customer']).default('internal') }).parse(req.body); const job: any = await RepairJob.findOne(scope({ _id: id(req.params.jobId), organizationId: partner._id }, member, elevated)); if (!job) throw AppError.notFound('Repair record not found'); job.notes.push({ ...input, actorId: userId }); await job.save(); await audit(req, 'NOTE_ADDED', String(partner._id), String(job._id), { visibility: input.visibility }); res.json({ job });
}));

// Repairer audit feed: reads the shared immutable audit ledger; never creates a parallel event store.
router.get('/audit-feed', route(async (req, res) => {
  const { partner, member, elevated } = await context(req, 'repair.jobs.read');
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
  const before = req.query.before ? new Date(String(req.query.before)) : null;
  if (before && Number.isNaN(before.getTime())) throw AppError.badRequest('Invalid audit cursor');
  const filter: any = { resource: 'repair_job', 'metadata.organizationId': String(partner._id), action: /^REPAIRER_/ };
  if (before) filter.createdAt = { $lt: before };
  if (!elevated) {
    const jobs: any[] = await RepairJob.find(scope({ organizationId: partner._id }, member, elevated)).select('_id').lean();
    filter.resourceId = { $in: jobs.map(j => String(j._id)) };
  }
  const events = await AuditLog.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).select('action resource resourceId userId metadata createdAt').lean();
  const hasMore = events.length > limit;
  const page = events.slice(0, limit);
  res.json({ events: page.map((e: any) => ({
    eventRef: String(e._id), action: e.action, resourceId: e.resourceId,
    actorId: e.userId, occurredAt: e.createdAt, metadata: e.metadata || {},
    correlationId: e.metadata?.correlationId || null
  })), nextBefore: hasMore ? page[page.length - 1]?.createdAt : null });
}));

// Report history is scoped to the authenticated organization and branch membership.
router.get('/reports', route(async (req, res) => {
  const { partner, member, elevated } = await context(req, 'repair.jobs.read');
  const filter: any = { organizationId: partner._id, status: 'available' };
  if (!elevated) filter.branchId = { $in: member?.branchIds || [] };
  if (req.query.jobId) filter.repairJobId = id(String(req.query.jobId));
  const reports = await RepairerReportArtifact.find(filter).sort({ createdAt: -1 }).limit(Math.min(100, Math.max(1, Number(req.query.limit || 50))))
    .select('reportRef repairJobId branchId reportType sha256 sizeBytes generatedBy createdAt').lean();
  res.json({ reports });
}));

// Reports are generated from the persisted repair job and stored privately; downloads are re-authorized.
router.post('/repair-jobs/:jobId/reports', route(async (req, res) => {
  const { partner, member, userId, elevated } = await context(req, 'repair.jobs.read');
  const input = z.object({ reportType: z.enum(['intake','repair_history','completion','handover','audit_chronology']).default('repair_history') }).parse(req.body || {});
  const job: any = await RepairJob.findOne(scope({ _id: id(req.params.jobId), organizationId: partner._id }, member, elevated))
    .select('-device.serialNumber -device.serialNumberHash -customer.email -notes.body').lean();
  if (!job) throw AppError.notFound('Repair record not found');
  const reportRef = `RPR-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomBytes(4).toString('hex').toUpperCase()}`;
  const storageRoot = path.resolve(process.env.BUSINESS_REPORT_STORAGE_DIR || path.join(process.cwd(), 'private-business-reports'));
  const storageKey = `${String(partner._id)}/repairer/${randomBytes(16).toString('hex')}.pdf`;
  const target = path.resolve(storageRoot, storageKey);
  if (!target.startsWith(storageRoot + path.sep)) throw new AppError('Invalid report storage path', 500, 'REPORT_STORAGE_INVALID');
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `SIMTRACE Repair Report ${reportRef}`, Author: 'SIMTRACE' } });
  const hash = createHash('sha256'); let sizeBytes = 0;
  const output = createWriteStream(target, { flags: 'wx', mode: 0o600 });
  doc.on('data', (chunk: Buffer) => { hash.update(chunk); sizeBytes += chunk.length; });
  const finished = new Promise<void>((resolve, reject) => { output.on('finish', resolve); output.on('error', reject); doc.on('error', reject); });
  doc.pipe(output);
  doc.fontSize(20).fillColor('#102a43').text('SIMTRACE');
  doc.fontSize(13).fillColor('#334e68').text('REPAIR SERVICE REPORT');
  doc.moveDown().fontSize(10).fillColor('#486581').text(`Report: ${reportRef}`);
  doc.text(`Generated: ${new Date().toISOString()}`);
  doc.text(`Repair reference: ${job.repairRef}`);
  doc.text(`Report type: ${input.reportType.replace(/_/g, ' ')}`);
  doc.text(`Status: ${job.status}`);
  doc.text(`Branch: ${job.branchId ? String(job.branchId) : 'Not assigned'}`);
  doc.text(`Device: ${[job.device?.brand, job.device?.model, job.device?.type].filter(Boolean).join(' ') || 'Not recorded'}`);
  doc.text(`IMEI: ${job.device?.imeiMasked || 'Not recorded'}`);
  doc.text(`Identity resolution: ${job.identityResolution || 'unresolved'}`);
  doc.text(`Customer: ${job.customer?.name || 'Not recorded'}`);
  doc.moveDown().fontSize(12).fillColor('#102a43').text('Repair chronology');
  for (const event of (job.events || []).slice(-100)) {
    doc.fontSize(9).fillColor('#334e68').text(`${event.createdAt ? new Date(event.createdAt).toISOString() : 'Time unavailable'} | ${event.action || 'event'} | ${event.from || ''} → ${event.to || ''} | Actor: ${event.actorId || 'unavailable'}`);
    if (event.note) doc.text(`Note: ${String(event.note).slice(0, 500)}`);
  }
  doc.moveDown().fontSize(8).fillColor('#627d98').text('This report reflects records available to this repair organization at generation time. SIMTRACE internal results are not external registry clearance. Missing information is not proof of absence.');
  doc.end(); await finished;
  const file = await stat(target); const sha256 = hash.digest('hex');
  const artifact = await RepairerReportArtifact.create({
    reportRef, organizationId: partner._id, branchId: job.branchId || null,
    repairJobId: job._id, reportType: input.reportType, storageKey,
    sha256, sizeBytes: file.size, generatedBy: userId, status: 'available'
  });
  await audit(req, 'REPORT_GENERATED', String(partner._id), String(job._id), { reportRef, reportType: input.reportType, sha256 });
  res.status(201).json({ report: { id: artifact._id, reportRef, reportType: input.reportType, sha256, sizeBytes: file.size, generatedAt: artifact.createdAt } });
}));

router.get('/reports/:reportId/download', route(async (req, res) => {
  const { partner, member, elevated } = await context(req, 'repair.jobs.read');
  const artifact: any = await RepairerReportArtifact.findOne({ _id: id(req.params.reportId), organizationId: partner._id, status: 'available' }).lean();
  if (!artifact) throw AppError.notFound('Repair report not found');
  const job: any = await RepairJob.findOne(scope({ _id: artifact.repairJobId, organizationId: partner._id }, member, elevated)).select('_id').lean();
  if (!job) throw AppError.notFound('Repair report not found');
  const storageRoot = path.resolve(process.env.BUSINESS_REPORT_STORAGE_DIR || path.join(process.cwd(), 'private-business-reports'));
  const target = path.resolve(storageRoot, artifact.storageKey);
  if (!target.startsWith(storageRoot + path.sep)) throw new AppError('Invalid report storage path', 500, 'REPORT_STORAGE_INVALID');
  const file = await readFile(target);
  if (file.length !== artifact.sizeBytes || createHash('sha256').update(file).digest('hex') !== artifact.sha256) {
    throw new AppError('Stored report failed integrity verification', 409, 'REPORT_INTEGRITY_FAILURE');
  }
  await audit(req, 'REPORT_DOWNLOADED', String(partner._id), String(job._id), { reportRef: artifact.reportRef, sha256: artifact.sha256 });
  res.type('application/pdf').setHeader('Content-Disposition', `attachment; filename="${artifact.reportRef}.pdf"`).sendFile(target);
}));

export default router;
