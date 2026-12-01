import crypto from "node:crypto";
import mongoose, { Types } from "mongoose";
import { Device } from "../../models/device.model.js";
import { LostDeviceReport } from "../../models/lostDeviceReport.model.js";
import { DeviceDispute } from "../../models/deviceDispute.model.js";
import { DeviceEvidence } from "../../models/deviceEvidence.model.js";
import { PoliceInvestigationCase, PoliceInvestigationEvent, type InvestigationCaseStatus } from "../../models/policeInvestigationCase.model.js";
import { GovernmentOfficerIdentity, GovernmentOfficerAppointment, GovernmentOfficerAssignment, OfficerRoleGrant } from "../../models/lawEnforcementOfficer.model.js";
import { hashDeviceIdentifier, isValidDeviceIdentifier, normalizeDeviceIdentifier, maskDeviceIdentifier } from "../deviceIdentifier.service.js";
import { appendGovernanceEvent } from "./adoption.service.js";
import type { OfficerActor } from "./officer-governance.service.js";

const id = () => crypto.randomUUID();
const now = () => new Date();
const transitions: Record<InvestigationCaseStatus, InvestigationCaseStatus[]> = {
  SUBMITTED: ["AWAITING_SUPERVISORY_REVIEW", "ACCEPTED", "CLOSED"],
  AWAITING_SUPERVISORY_REVIEW: ["ACCEPTED", "ON_HOLD", "CLOSED"],
  ACCEPTED: ["ASSIGNED", "ACTIVE", "ON_HOLD", "CLOSED"],
  ASSIGNED: ["ACTIVE", "ON_HOLD", "ESCALATED", "CLOSED"],
  ACTIVE: ["AWAITING_EVIDENCE", "ESCALATED", "ON_HOLD", "CLOSED"],
  AWAITING_EVIDENCE: ["ACTIVE", "ESCALATED", "ON_HOLD", "CLOSED"],
  ESCALATED: ["ACTIVE", "ON_HOLD", "CLOSED"],
  ON_HOLD: ["ACTIVE", "ESCALATED", "CLOSED"],
  CLOSED: ["REOPENED"],
  REOPENED: ["ACTIVE", "ON_HOLD", "CLOSED"],
};

function assertCaseScope(record: { authorityId: string; assignedUnitId: string; assignedOfficerId?: string }, actor: OfficerActor) {
  if (record.authorityId !== actor.authorityId || !actor.scopeUnitIds.includes(record.assignedUnitId)) throw new Error("Investigation case is outside the officer's authorized command scope");
  if (record.assignedOfficerId && record.assignedOfficerId !== actor.officerId && !["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN", "STATION_COMMANDER", "SUPERVISOR", "READ_ONLY_OVERSIGHT"].includes(actor.roleCode)) {
    throw new Error("Investigation case is assigned to another officer");
  }
}

export async function lookupCanonicalDevice(input: { identifier: string; identifierType: "IMEI"; purpose: string }, actor: OfficerActor) {
  const normalized = normalizeDeviceIdentifier(input.identifier);
  if (input.identifierType !== "IMEI" || !isValidDeviceIdentifier(normalized)) throw new Error("Only a valid IMEI lookup is currently supported");
  if (!input.purpose?.trim() || input.purpose.trim().length < 8 || input.purpose.length > 500) throw new Error("A specific investigation purpose is required");
  const digest = hashDeviceIdentifier(normalized);
  const device: any = await Device.findOne({ imeiHash: digest }).select("_id make model category status ownershipVerificationStatus createdAt").lean();
  const result = device ? {
    outcome: "EXACT_MATCH",
    device: { deviceId: String(device._id), make: device.make, model: device.model, category: device.category, status: device.status, ownershipVerificationStatus: device.ownershipVerificationStatus, maskedIdentifier: maskDeviceIdentifier(normalized) },
  } : { outcome: "NO_MATCH", device: null, message: "No matching SIMTRACE device record was found. This is not a clearance or proof of device status." };
  await appendGovernanceEvent({
    eventType: device ? "POLICE_DEVICE_LOOKUP_MATCH" : "POLICE_DEVICE_LOOKUP_NO_MATCH",
    actorId: actor.userId, resourceType: "DEVICE_LOOKUP", resourceId: device ? String(device._id) : "NO_MATCH",
    payload: { officerId: actor.officerId, authorityId: actor.authorityId, scopeUnitIds: actor.scopeUnitIds, identifierType: "IMEI", identifierDigest: digest, purpose: input.purpose.trim().slice(0, 500), outcome: result.outcome },
  });
  return result;
}

export async function createInvestigationCase(input: {
  incidentId: string; assignedUnitId: string; category: "REPORTED_LOST" | "REPORTED_THEFT" | "DEVICE_RECOVERY" | "OWNERSHIP_DISPUTE" | "DEVICE_FRAUD" | "OTHER";
  priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT"; purpose: string; summary: string; idempotencyKey: string;
}, actor: OfficerActor) {
  if (!Types.ObjectId.isValid(input.incidentId)) throw new Error("A valid originating incident is required");
  if (!actor.scopeUnitIds.includes(input.assignedUnitId)) throw new Error("Target unit is outside the officer's command scope");
  if (!input.purpose?.trim() || input.purpose.length > 500 || !input.summary?.trim() || input.summary.length > 2000) throw new Error("Investigation purpose and summary are required");
  if (!/^[A-Za-z0-9:_-]{16,128}$/.test(input.idempotencyKey || "")) throw new Error("A valid idempotency key is required");
  const incident: any = await LostDeviceReport.findById(input.incidentId).select("_id deviceId classification status active createdAt").lean();
  if (!incident) throw new Error("The originating SIMTRACE incident was not found");
  if (!incident.active || ["WITHDRAWN", "REJECTED"].includes(incident.status)) throw new Error("The originating incident is not eligible for a new investigation");
  const caseId = id();
  const caseReference = `ST-INV-${new Date().getUTCFullYear()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
  const timestamp = now();
  const session = await mongoose.startSession();
  let created: any;
  try {
    await session.withTransaction(async () => {
      const priorEvent = await PoliceInvestigationEvent.findOne({ authorityId: actor.authorityId, idempotencyKey: input.idempotencyKey }).session(session).lean();
      if (priorEvent) {
        const priorCase: any = await PoliceInvestigationCase.findOne({ caseId: priorEvent.caseId }).session(session).lean();
        if (!priorCase || String(priorCase.sourceIncidentId) !== String(incident._id)) throw new Error("Idempotency key is already bound to a different operation");
        assertCaseScope(priorCase, actor);
        created = priorCase;
        return;
      }
      const duplicate = await PoliceInvestigationCase.findOne({ authorityId: actor.authorityId, sourceIncidentId: incident._id }).session(session).lean();
      if (duplicate) throw new Error("An investigation case already exists for this originating incident");
      const [record] = await PoliceInvestigationCase.create([{
        caseId, caseReference, authorityId: actor.authorityId, originatingUnitId: input.assignedUnitId, assignedUnitId: input.assignedUnitId,
        sourceIncidentId: incident._id, canonicalDeviceId: incident.deviceId, category: input.category,
        status: "SUBMITTED", priority: input.priority || "NORMAL", purpose: input.purpose.trim(), summary: input.summary.trim(),
        openedByOfficerId: actor.officerId, openedAt: timestamp, lastActivityAt: timestamp, version: 1,
      }], { session });
      await PoliceInvestigationEvent.create([{
        eventId: id(), caseId, authorityId: actor.authorityId, eventType: "CASE_SUBMITTED", actorOfficerId: actor.officerId,
        actorUnitId: input.assignedUnitId, toStatus: "SUBMITTED", reason: input.purpose.trim(), sourceRecordId: String(incident._id),
        idempotencyKey: input.idempotencyKey, occurredAt: timestamp,
      }], { session });
      created = record.toObject();
    });
  } finally { await session.endSession(); }
  if (!created) throw new Error("Case creation did not produce a persisted result");
  await appendGovernanceEvent({ eventType: "POLICE_INVESTIGATION_CASE_CREATED", actorId: actor.userId, resourceType: "POLICE_INVESTIGATION_CASE", resourceId: caseId, payload: { caseReference, incidentId: String(incident._id), deviceId: String(incident.deviceId), unitId: input.assignedUnitId, category: input.category } });
  return created.toObject();
}

export async function listInvestigationCases(actor: OfficerActor, options: { status?: string; limit?: number; before?: string } = {}) {
  const limit = Math.min(50, Math.max(1, options.limit || 25));
  const query: Record<string, any> = { authorityId: actor.authorityId, assignedUnitId: { $in: actor.scopeUnitIds } };
  if (options.status) query.status = options.status;
  if (options.before && Number.isFinite(new Date(options.before).getTime())) query.lastActivityAt = { $lt: new Date(options.before) };
  if (!["NATIONAL_COMMAND_ADMIN", "REGIONAL_ADMIN", "COUNTY_ADMIN", "STATION_COMMANDER", "SUPERVISOR", "READ_ONLY_OVERSIGHT"].includes(actor.roleCode)) query.assignedOfficerId = actor.officerId;
  const rows = await PoliceInvestigationCase.find(query).select("-purpose -summary").sort({ lastActivityAt: -1, caseId: 1 }).limit(limit + 1).lean();
  return { items: rows.slice(0, limit), page: { limit, hasMore: rows.length > limit, nextBefore: rows.length > limit ? rows[limit - 1].lastActivityAt.toISOString() : null } };
}

export async function getInvestigationCase(caseId: string, actor: OfficerActor) {
  const record = await PoliceInvestigationCase.findOne({ caseId, authorityId: actor.authorityId }).lean();
  if (!record) throw new Error("Investigation case not found");
  assertCaseScope(record, actor);
  const [events, incident] = await Promise.all([
    PoliceInvestigationEvent.find({ caseId, authorityId: actor.authorityId }).sort({ occurredAt: 1, eventId: 1 }).limit(200).lean(),
    LostDeviceReport.findById(record.sourceIncidentId).select("classification status active createdAt updatedAt").lean(),
  ]);
  return { case: record, sourceIncident: incident, events };
}

export async function transitionInvestigationCase(input: { caseId: string; toStatus: InvestigationCaseStatus; reason: string; idempotencyKey: string; expectedVersion: number }, actor: OfficerActor) {
  if (!input.reason?.trim() || input.reason.length > 1000 || !/^[A-Za-z0-9:_-]{16,128}$/.test(input.idempotencyKey || "")) throw new Error("Transition reason and idempotency key are required");
  const session = await mongoose.startSession();
  let updated: any;
  let from: InvestigationCaseStatus | undefined;
  try {
    await session.withTransaction(async () => {
      const prior = await PoliceInvestigationEvent.findOne({ authorityId: actor.authorityId, idempotencyKey: input.idempotencyKey }).session(session).lean();
      if (prior) {
        if (prior.caseId !== input.caseId) throw new Error("Idempotency key is already bound to a different case operation");
        const priorCase: any = await PoliceInvestigationCase.findOne({ caseId: prior.caseId }).session(session).lean();
        if (!priorCase) throw new Error("Previously processed case operation cannot be resolved");
        assertCaseScope(priorCase, actor); updated = priorCase; return;
      }
      const record = await PoliceInvestigationCase.findOne({ caseId: input.caseId, authorityId: actor.authorityId }).session(session);
      if (!record) throw new Error("Investigation case not found");
      assertCaseScope(record, actor);
      if (record.version !== input.expectedVersion) throw new Error("Investigation case changed; refresh before retrying");
      from = record.status as InvestigationCaseStatus;
      if (!transitions[from]?.includes(input.toStatus)) throw new Error(`Illegal investigation case transition: ${from} -> ${input.toStatus}`);
      if (["ACCEPTED", "CLOSED", "REOPENED", "ON_HOLD"].includes(input.toStatus) && !["SUPERVISOR", "STATION_COMMANDER", "COUNTY_ADMIN", "REGIONAL_ADMIN", "NATIONAL_COMMAND_ADMIN"].includes(actor.roleCode)) throw new Error("This case transition requires supervisory authorization");
      const timestamp = now();
      updated = await PoliceInvestigationCase.findOneAndUpdate(
        { caseId: input.caseId, authorityId: actor.authorityId, version: input.expectedVersion, status: from },
        { $set: { status: input.toStatus, lastActivityAt: timestamp, ...(input.toStatus === "CLOSED" ? { closureReason: input.reason, closedByOfficerId: actor.officerId, closedAt: timestamp } : {}) }, $inc: { version: 1 } },
        { new: true, runValidators: true, session },
      );
      if (!updated) throw new Error("Concurrent case update detected; refresh and retry");
      await PoliceInvestigationEvent.create([{ eventId: id(), caseId: input.caseId, authorityId: actor.authorityId, eventType: "CASE_STATUS_TRANSITION", actorOfficerId: actor.officerId, actorUnitId: record.assignedUnitId, fromStatus: from, toStatus: input.toStatus, reason: input.reason.trim(), idempotencyKey: input.idempotencyKey, occurredAt: timestamp }], { session });
    });
  } finally { await session.endSession(); }
  if (!updated) throw new Error("Case transition did not produce a persisted result");
  if (from) await appendGovernanceEvent({ eventType: "POLICE_INVESTIGATION_CASE_TRANSITION", actorId: actor.userId, resourceType: "POLICE_INVESTIGATION_CASE", resourceId: input.caseId, payload: { from, to: input.toStatus, reason: input.reason.trim(), version: updated.version } });
  return updated.toObject ? updated.toObject() : updated;
}

export async function assignInvestigationCase(input: { caseId: string; targetOfficerId: string; reason: string; idempotencyKey: string; expectedVersion: number }, actor: OfficerActor) {
  if (!["SUPERVISOR", "STATION_COMMANDER", "COUNTY_ADMIN", "REGIONAL_ADMIN", "NATIONAL_COMMAND_ADMIN"].includes(actor.roleCode)) throw new Error("Supervisory authority is required to assign an investigation");
  if (!input.reason?.trim() || input.reason.length > 1000 || !/^[A-Za-z0-9:_-]{16,128}$/.test(input.idempotencyKey || "")) throw new Error("Assignment reason and idempotency key are required");
  if (input.targetOfficerId === actor.officerId) throw new Error("Self-assignment is not permitted");
  const caseRecord = await PoliceInvestigationCase.findOne({ caseId: input.caseId, authorityId: actor.authorityId }).lean();
  if (!caseRecord) throw new Error("Investigation case not found");
  assertCaseScope(caseRecord, actor);
  if (!["SUBMITTED", "AWAITING_SUPERVISORY_REVIEW", "ACCEPTED", "ASSIGNED"].includes(caseRecord.status)) throw new Error("Case cannot be assigned from its current status");
  if (!actor.scopeUnitIds.includes(caseRecord.assignedUnitId)) throw new Error("Case is outside actor command scope");
  const targetIdentity = await GovernmentOfficerIdentity.findOne({ officerId: input.targetOfficerId, authorityId: actor.authorityId, status: "VERIFIED" }).lean();
  if (!targetIdentity) throw new Error("Receiving officer identity is not verified");
  const nowAt = now();
  const [appointment, assignment, grants] = await Promise.all([
    GovernmentOfficerAppointment.findOne({ officerId: input.targetOfficerId, authorityId: actor.authorityId, status: "ACTIVE", effectiveFrom: { $lte: nowAt }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: nowAt } }] }).lean(),
    GovernmentOfficerAssignment.findOne({ officerId: input.targetOfficerId, authorityId: actor.authorityId, status: "ACTIVE", unitId: caseRecord.assignedUnitId, effectiveFrom: { $lte: nowAt }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: nowAt } }] }).lean(),
    OfficerRoleGrant.find({ officerId: input.targetOfficerId, authorityId: actor.authorityId, status: "ACTIVE", effectiveFrom: { $lte: nowAt }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: nowAt } }] }).lean(),
  ]);
  if (!appointment || !assignment || !grants.some(g => ["INVESTIGATING_OFFICER", "SUPERVISOR"].includes(g.roleCode) && g.scopeUnitIds.includes(caseRecord.assignedUnitId))) throw new Error("Receiving officer lacks a current appointment, assignment or investigation permission in this unit");
  const session = await mongoose.startSession();
  let updated: any;
  try {
    await session.withTransaction(async () => {
      const prior = await PoliceInvestigationEvent.findOne({ authorityId: actor.authorityId, idempotencyKey: input.idempotencyKey }).session(session).lean();
      if (prior) {
        if (prior.caseId !== input.caseId) throw new Error("Idempotency key is already bound to a different case operation");
        const priorCase: any = await PoliceInvestigationCase.findOne({ caseId: prior.caseId }).session(session).lean();
        if (!priorCase) throw new Error("Previously processed case operation cannot be resolved");
        assertCaseScope(priorCase, actor); updated = priorCase; return;
      }
      updated = await PoliceInvestigationCase.findOneAndUpdate(
        { caseId: input.caseId, authorityId: actor.authorityId, version: input.expectedVersion },
        { $set: { assignedOfficerId: input.targetOfficerId, status: "ASSIGNED", lastActivityAt: nowAt }, $inc: { version: 1 } },
        { new: true, runValidators: true, session },
      );
      if (!updated) throw new Error("Concurrent case update detected; refresh and retry");
      await PoliceInvestigationEvent.create([{ eventId: id(), caseId: input.caseId, authorityId: actor.authorityId, eventType: "CASE_ASSIGNED", actorOfficerId: actor.officerId, actorUnitId: caseRecord.assignedUnitId, fromStatus: caseRecord.status, toStatus: "ASSIGNED", reason: input.reason.trim(), sourceRecordId: input.targetOfficerId, idempotencyKey: input.idempotencyKey, occurredAt: nowAt }], { session });
    });
  } finally { await session.endSession(); }
  await appendGovernanceEvent({ eventType: "POLICE_INVESTIGATION_CASE_ASSIGNED", actorId: actor.userId, resourceType: "POLICE_INVESTIGATION_CASE", resourceId: input.caseId, payload: { targetOfficerId: input.targetOfficerId, reason: input.reason.trim() } });
  return updated?.toObject ? updated.toObject() : updated;
}

export async function addInvestigationNote(input: { caseId: string; note: string; idempotencyKey: string }, actor: OfficerActor) {
  if (!input.note?.trim() || input.note.length > 2000 || !/^[A-Za-z0-9:_-]{16,128}$/.test(input.idempotencyKey || "")) throw new Error("A note and idempotency key are required");
  const record = await PoliceInvestigationCase.findOne({ caseId: input.caseId, authorityId: actor.authorityId });
  if (!record) throw new Error("Investigation case not found");
  assertCaseScope(record, actor);
  if (record.status === "CLOSED") throw new Error("Closed cases cannot accept new investigation notes");
  const session = await mongoose.startSession();
  let event: any;
  try {
    await session.withTransaction(async () => {
      const prior = await PoliceInvestigationEvent.findOne({ authorityId: actor.authorityId, idempotencyKey: input.idempotencyKey }).session(session).lean();
      if (prior) {
        if (prior.caseId !== input.caseId) throw new Error("Idempotency key is already bound to a different case operation");
        event = prior; return;
      }
      const timestamp = now();
      const updated = await PoliceInvestigationCase.updateOne(
        { caseId: input.caseId, authorityId: actor.authorityId, version: record.version, status: { $ne: "CLOSED" } },
        { $set: { lastActivityAt: timestamp }, $inc: { version: 1 } }, { session },
      );
      if (updated.modifiedCount !== 1) throw new Error("Case changed or closed; refresh before adding a note");
      const [created] = await PoliceInvestigationEvent.create([{ eventId: id(), caseId: input.caseId, authorityId: actor.authorityId, eventType: "INVESTIGATION_NOTE_ADDED", actorOfficerId: actor.officerId, actorUnitId: record.assignedUnitId, reason: input.note.trim(), idempotencyKey: input.idempotencyKey, occurredAt: timestamp }], { session });
      event = created.toObject();
    });
  } finally { await session.endSession(); }
  await appendGovernanceEvent({ eventType: "POLICE_INVESTIGATION_NOTE_ADDED", actorId: actor.userId, resourceType: "POLICE_INVESTIGATION_CASE", resourceId: input.caseId, payload: { officerId: actor.officerId, eventId: event.eventId } });
  return event;
}

export async function getInvestigationChronology(caseId: string, actor: OfficerActor, limit = 50) {
  const record = await PoliceInvestigationCase.findOne({ caseId, authorityId: actor.authorityId }).lean();
  if (!record) throw new Error("Investigation case not found");
  assertCaseScope(record, actor);
  const safeDevice: any = await Device.findById(record.canonicalDeviceId).select("make model category status ownershipVerificationStatus createdAt").lean();
  const [report, dispute, evidence, caseEvents] = await Promise.all([
    LostDeviceReport.findById(record.sourceIncidentId).select("classification status active createdAt updatedAt").lean(),
    DeviceDispute.find({ deviceId: record.canonicalDeviceId }).select("reason status active createdAt updatedAt resolvedAt").lean(),
    DeviceEvidence.find({ deviceId: record.canonicalDeviceId, status: { $nin: ["deleted", "rejected"] } }).select("evidenceType status malwareScanStatus custodySequence custodyHeadHash legalHold sourceMethod sourceCapturedAt receivedAt createdAt").lean(),
    PoliceInvestigationEvent.find({ caseId, authorityId: actor.authorityId }).select("eventId eventType fromStatus toStatus occurredAt reason sourceRecordId actorOfficerId").lean(),
  ]);
  const events: any[] = [];
  if (safeDevice) events.push({ eventId: `device:${String(record.canonicalDeviceId)}`, eventType: "DEVICE_REGISTERED", source: "Device", occurredAt: safeDevice.createdAt, verification: safeDevice.ownershipVerificationStatus, summary: `${safeDevice.make || "Unknown manufacturer"} ${safeDevice.model || "device"} registered`, classification: "DEVICE_METADATA" });
  if (report) events.push({ eventId: `incident:${String(record.sourceIncidentId)}`, eventType: "ORIGINAL_INCIDENT_REPORTED", source: "LostDeviceReport", occurredAt: report.createdAt, verification: "REPORTED", summary: `Incident classification: ${report.classification}; current report status: ${report.status}`, classification: "RESTRICTED_INCIDENT_SUMMARY" });
  for (const d of dispute) events.push({ eventId: `dispute:${String(d._id)}`, eventType: "DEVICE_DISPUTE_RECORDED", source: "DeviceDispute", occurredAt: d.createdAt, verification: "REPORTED", summary: `A device dispute is recorded (${d.reason}; ${d.status})`, classification: "RESTRICTED_DISPUTE_SUMMARY" });
  for (const e of evidence) events.push({ eventId: `evidence:${String(e._id)}`, eventType: "EVIDENCE_REGISTERED", source: "DeviceEvidence", occurredAt: e.createdAt, verification: e.status, summary: `Evidence reference recorded (${e.evidenceType}; scan ${e.malwareScanStatus}; custody sequence ${e.custodySequence}; legal hold ${e.legalHold ? "active" : "not indicated"})`, classification: "EVIDENCE_METADATA_ONLY" });
  for (const e of caseEvents) events.push({ eventId: e.eventId, eventType: e.eventType, source: "PoliceInvestigationEvent", occurredAt: e.occurredAt, verification: "RECORDED", summary: e.reason, classification: "CASE_EVENT" });
  events.sort((a,b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime() || a.eventId.localeCompare(b.eventId));
  const bounded = events.slice(-Math.min(100, Math.max(1, limit)));
  await appendGovernanceEvent({ eventType: "POLICE_INVESTIGATION_CHRONOLOGY_ACCESSED", actorId: actor.userId, resourceType: "POLICE_INVESTIGATION_CASE", resourceId: caseId, payload: { officerId: actor.officerId, eventCount: bounded.length } });
  return { device: safeDevice ? { deviceId: String(record.canonicalDeviceId), make: safeDevice.make, model: safeDevice.model, category: safeDevice.category, status: safeDevice.status, ownershipVerificationStatus: safeDevice.ownershipVerificationStatus } : null, events: bounded, coverage: { sourceIncident: true, device: true, disputes: true, evidenceMetadata: true, businessInspections: false, repairHistory: false, ownershipIdentity: false, location: false, complete: false }, limitations: ["This is a case-scoped, permission-filtered chronology of selected SIMTRACE source records, not a complete device history.", "Business and repair encounters are intentionally excluded from this police projection until separately approved and scoped.", "Evidence contents, owner identity and location are not disclosed by this endpoint.", "A reported allegation or device status is not a finding of criminal responsibility."] };
}
