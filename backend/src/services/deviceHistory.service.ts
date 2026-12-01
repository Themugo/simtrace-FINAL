import { Types } from 'mongoose';
import { Device } from '../models/device.model.js';
import { LostDeviceReport } from '../models/lostDeviceReport.model.js';
import { BusinessInspection } from '../models/businessInspection.model.js';
import { RepairJob } from '../models/repairJob.model.js';
import { DeviceIdentifierObservation } from '../models/deviceIdentifierObservation.model.js';
import { DeviceEvidence } from '../models/deviceEvidence.model.js';
import { DeviceDispute } from '../models/deviceDispute.model.js';

export type HistoryRole = 'owner'|'buyer'|'repair_technician'|'repair_manager'|'reviewer'|'investigator'|'super_admin';
export async function aggregateDeviceHistory(deviceId: string, options: { role: HistoryRole; organizationId?: string; branchIds?: string[]; includeUnassignedBranch?: boolean; limit?: number; before?: string }) {
  if (!Types.ObjectId.isValid(deviceId)) throw new Error('Invalid device reference');
  const id = new Types.ObjectId(deviceId); const limit = Math.min(100, Math.max(1, options.limit || 50));
  const device: any = await Device.findById(id).select('status ownershipVerificationStatus createdAt updatedAt make model category securityHold ownershipHistory').lean();
  if (!device) return null;
  const orgScoped = ['repair_technician','repair_manager'].includes(options.role);
  const lawEnforcementScoped = options.role === 'investigator';
  const branchScope = orgScoped ? (options.includeUnassignedBranch ? { $or: [{ branchId: { $in: (options.branchIds || []).map(x => new Types.ObjectId(x)) } }, { branchId: null }] } : { branchId: { $in: (options.branchIds || []).map(x => new Types.ObjectId(x)) } }) : {};
  const [reports, inspections, repairs, observations, evidence, disputes] = await Promise.all([
    LostDeviceReport.find({ deviceId: id }).select('classification status active createdAt updatedAt history recoveryUpdates').lean(),
    lawEnforcementScoped ? Promise.resolve([]) : BusinessInspection.find({ matchedDeviceId: id, ...(orgScoped ? { organizationId: options.organizationId, ...branchScope } : {}) }).select('inspectionRef organizationId branchId createdBy status verification createdAt completedAt').lean(),
    lawEnforcementScoped ? Promise.resolve([]) : RepairJob.find({ canonicalDeviceId: id, ...(orgScoped ? { organizationId: options.organizationId, ...branchScope } : {}) }).select('repairRef organizationId branchId createdBy status events createdAt updatedAt').lean(),
    lawEnforcementScoped ? Promise.resolve([]) : DeviceIdentifierObservation.find({ deviceId: id, ...(orgScoped ? { organizationId: options.organizationId, ...branchScope } : {}) }).select('observationRef identifierType maskedValue captureMethod verificationStatus validation actorId organizationId branchId capturedAt receivedAt').lean(),
    (orgScoped || lawEnforcementScoped) ? Promise.resolve([]) : DeviceEvidence.find({ deviceId: id }).select('evidenceType createdAt malwareScanStatus').lean(),
    DeviceDispute.find({ deviceId: id }).select('reason status active createdAt updatedAt resolvedAt').lean(),
  ]);
  const events: any[] = [{ eventId: `device:${String(id)}`, eventType: 'DEVICE_REGISTERED', sourceSystem: 'device', sourceRecordId: String(id), occurredAt: device.createdAt, verificationStatus: device.ownershipVerificationStatus, visibility: 'operational' }];
  if (!lawEnforcementScoped) for (const h of (device.ownershipHistory || []) as any[]) events.push({ eventId: `ownership:${h._id || h.occurredAt}`, eventType: 'OWNERSHIP_HISTORY_EVENT', sourceSystem: 'device_ownership_history', sourceRecordId: String(id), occurredAt: h.occurredAt, action: h.action, method: h.method, visibility: 'owner_or_reviewer' });
  for (const r of reports as any[]) {
    events.push({ eventId: `incident:${r._id}`, eventType: r.classification === 'confirmed_theft' ? 'THEFT_REPORT_SUBMITTED' : 'LOST_REPORT_SUBMITTED', sourceSystem: 'lost_device_report', sourceRecordId: String(r._id), occurredAt: r.createdAt, status: r.status, active: r.active, visibility: 'adverse_status' });
    for (const h of r.history || []) events.push({ eventId: `incident-history:${r._id}:${h._id || h.occurredAt}`, eventType: String(h.action || 'INCIDENT_UPDATED').toUpperCase(), sourceSystem: 'lost_device_report', sourceRecordId: String(r._id), occurredAt: h.occurredAt, status: h.toStatus, visibility: 'adverse_status' });
    if (!lawEnforcementScoped) for (const h of r.recoveryUpdates || []) events.push({ eventId: `recovery:${r._id}:${h._id}`, eventType: 'DEVICE_RECOVERY_UPDATE', sourceSystem: 'lost_device_report', sourceRecordId: String(r._id), occurredAt: h.submittedAt, visibility: 'adverse_status' });
  }
  for (const i of inspections as any[]) events.push({ eventId: `inspection:${i._id}`, eventType: 'DEVICE_INSPECTED', sourceSystem: 'business_inspection', sourceRecordId: String(i._id), reference: i.inspectionRef, organizationId: String(i.organizationId), branchId: i.branchId ? String(i.branchId) : undefined, occurredAt: i.completedAt || i.createdAt, result: i.verification?.result, visibility: 'organization' });
  for (const j of repairs as any[]) for (const e of j.events || []) events.push({ eventId: `repair:${j._id}:${e._id || e.createdAt}`, eventType: 'REPAIR_LIFECYCLE_EVENT', sourceSystem: 'repair_job', sourceRecordId: String(j._id), reference: j.repairRef, organizationId: String(j.organizationId), branchId: j.branchId ? String(j.branchId) : undefined, occurredAt: e.createdAt || j.createdAt, action: e.action, status: e.to || j.status, visibility: 'organization' });
  for (const o of observations as any[]) events.push({ eventId: `identifier:${o._id}`, eventType: 'IDENTIFIER_CAPTURED', sourceSystem: 'identifier_observation', sourceRecordId: String(o._id), reference: o.observationRef, identifierType: o.identifierType, maskedValue: o.maskedValue, captureMethod: o.captureMethod, verificationStatus: o.verificationStatus, occurredAt: o.capturedAt, visibility: 'organization' });
  for (const d of disputes as any[]) events.push({ eventId: `dispute:${d._id}`, eventType: 'DEVICE_DISPUTED', sourceSystem: 'device_dispute', sourceRecordId: String(d._id), occurredAt: d.createdAt, status: d.status, active: d.active, visibility: 'adverse_status' });
  for (const e of evidence as any[]) events.push({ eventId: `evidence:${e._id}`, eventType: 'EVIDENCE_SUBMITTED', sourceSystem: 'device_evidence', sourceRecordId: String(e._id), evidenceType: e.evidenceType, occurredAt: e.createdAt, visibility: 'owner_or_reviewer' });
  const before = options.before ? new Date(options.before) : undefined;
  const filtered = events.filter(e => !before || new Date(e.occurredAt) < before).sort((a,b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  const safeDevice = { ...device }; delete safeDevice.ownershipHistory;
  return { device: { id: String(id), ...safeDevice }, events: filtered.slice(0, limit), page: { limit, hasMore: filtered.length > limit, nextBefore: filtered.length > limit ? new Date(filtered[limit - 1].occurredAt).toISOString() : null }, coverage: { device: true, ownershipHistory: !lawEnforcementScoped, incidents: true, disputes: true, inspections: !lawEnforcementScoped, repairs: !lawEnforcementScoped, identifiers: !lawEnforcementScoped, evidence: !orgScoped && !lawEnforcementScoped, transfers: false, authorizedSightings: false, complete: false }, limitations: [...(lawEnforcementScoped ? ['Investigator projection excludes owner identity, business inspections, repair encounters, identifier observations and evidence contents; use a case-authorized chronology endpoint for the narrower law-enforcement workflow.'] : []), 'Internal SIMTRACE records only; absence of a record is not universal registry clearance.', 'Some source families (formal transfer records and authorized sightings) are not yet projected into this timeline.', 'Repairer history is limited to the requesting organization and permitted branches.'] };
}
