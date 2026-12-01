import { GovernanceUnit, GovernmentAdoption, type GovernanceUnitType } from "../../models/lawEnforcementGovernance.model.js";
import { appendGovernanceEvent } from "./adoption.service.js";

const allowedParents: Record<GovernanceUnitType, GovernanceUnitType[]> = {
  NATIONAL_AUTHORITY: [], MINISTRY: ["NATIONAL_AUTHORITY"], NATIONAL_COMMAND: ["MINISTRY", "NATIONAL_AUTHORITY"],
  REGIONAL_COMMAND: ["NATIONAL_COMMAND"], COUNTY_COMMAND: ["REGIONAL_COMMAND", "NATIONAL_COMMAND"],
  SUBCOUNTY_COMMAND: ["COUNTY_COMMAND"], STATION: ["SUBCOUNTY_COMMAND", "COUNTY_COMMAND"],
  OPERATIONAL_UNIT: ["NATIONAL_COMMAND", "REGIONAL_COMMAND", "COUNTY_COMMAND", "SUBCOUNTY_COMMAND", "STATION"],
};

export interface CreateUnitInput {
  unitId: string; officialCode: string; officialName: string; unitType: GovernanceUnitType;
  authorityId: string; countryCode: string; jurisdictionCode: string; parentUnitId?: string;
  address?: string; contactReference?: string; effectiveAt: Date;
}

export async function createPendingGovernanceUnit(input: CreateUnitInput, actor: { userId: string; authorityId: string; allowedParentUnitIds: string[] }) {
  if (actor.authorityId !== input.authorityId) throw new Error("Authority scope mismatch");
  const authority = await GovernmentAdoption.findOne({ authorityId: input.authorityId, state: { $in: ["ADOPTION_VERIFIED", "APPROVED_FOR_TESTING", "TESTING_ONLY", "APPROVED_FOR_PRODUCTION", "ACTIVE"] } }).lean();
  if (!authority) throw new Error("A verified government authority is required");
  if (input.unitType === "NATIONAL_AUTHORITY") throw new Error("Root authority cannot be created through hierarchy administration");
  if (!input.parentUnitId) throw new Error("A parent unit is required");
  if (!actor.allowedParentUnitIds.includes(input.parentUnitId)) throw new Error("Actor is not delegated to administer this parent unit");
  const parent = await GovernanceUnit.findOne({ unitId: input.parentUnitId, authorityId: input.authorityId, status: "ACTIVE" }).lean();
  if (!parent || !allowedParents[input.unitType].includes(parent.unitType)) throw new Error("Invalid or inactive parent-child relationship");
  if (parent.countryCode !== input.countryCode || parent.jurisdictionCode !== input.jurisdictionCode) throw new Error("Cross-jurisdiction hierarchy changes are prohibited");
  if (input.effectiveAt < new Date()) throw new Error("New institutional units cannot be backdated");
  const existing = await GovernanceUnit.findOne({ authorityId: input.authorityId, jurisdictionCode: input.jurisdictionCode, officialCode: input.officialCode }).lean();
  if (existing) throw new Error("Official unit code already exists in this jurisdiction");
  const created = await GovernanceUnit.create({ ...input, createdBy: actor.userId, status: "PENDING_APPROVAL", version: 1 });
  await appendGovernanceEvent({ eventType: "HIERARCHY_UNIT_SUBMITTED", actorId: actor.userId, resourceType: "GOVERNANCE_UNIT", resourceId: input.unitId, payload: { unitType: input.unitType, parentUnitId: input.parentUnitId, jurisdictionCode: input.jurisdictionCode } });
  return created;
}

export async function approveGovernanceUnit(unitId: string, approver: { userId: string; authorityId: string; allowedParentUnitIds: string[] }, approvalEvidenceDigest: string) {
  if (!/^[a-f0-9]{64}$/.test(approvalEvidenceDigest)) throw new Error("Approval evidence digest is required");
  const unit = await GovernanceUnit.findOne({ unitId, authorityId: approver.authorityId, status: "PENDING_APPROVAL" });
  if (!unit || !unit.parentUnitId || !approver.allowedParentUnitIds.includes(unit.parentUnitId)) throw new Error("Unit is outside approver scope or is not pending");
  if (unit.createdBy === approver.userId) throw new Error("Submitter cannot approve their own hierarchy request");
  const parent = await GovernanceUnit.findOne({ unitId: unit.parentUnitId, authorityId: approver.authorityId, status: "ACTIVE" }).lean();
  if (!parent || !allowedParents[unit.unitType].includes(parent.unitType)) throw new Error("Parent unit is no longer valid");
  unit.status = "ACTIVE"; unit.approvedBy = approver.userId; unit.version += 1;
  await unit.save();
  await appendGovernanceEvent({ eventType: "HIERARCHY_UNIT_APPROVED", actorId: approver.userId, resourceType: "GOVERNANCE_UNIT", resourceId: unitId, payload: { version: unit.version, approvalEvidenceDigest } });
  return unit;
}

export async function changeGovernanceUnitStatus(unitId: string, status: "SUSPENDED" | "CLOSED", actor: { userId: string; authorityId: string; allowedParentUnitIds: string[] }, reasonDigest: string) {
  if (!/^[a-f0-9]{64}$/.test(reasonDigest)) throw new Error("Reason evidence digest is required");
  const unit = await GovernanceUnit.findOne({ unitId, authorityId: actor.authorityId });
  if (!unit || !unit.parentUnitId || !actor.allowedParentUnitIds.includes(unit.parentUnitId)) throw new Error("Unit is outside actor scope");
  if (unit.status !== "ACTIVE") throw new Error("Only active units can be suspended or closed");
  unit.status = status; unit.version += 1; if (status === "CLOSED") unit.closedAt = new Date();
  await unit.save();
  await appendGovernanceEvent({ eventType: `HIERARCHY_UNIT_${status}`, actorId: actor.userId, resourceType: "GOVERNANCE_UNIT", resourceId: unitId, payload: { version: unit.version, reasonDigest } });
  return unit;
}

export async function searchGovernanceUnits(input: { authorityId: string; jurisdictionCode: string; parentUnitId?: string; unitType?: GovernanceUnitType; status?: string; page?: number; pageSize?: number }) {
  const page = Math.max(1, Math.floor(input.page ?? 1)); const pageSize = Math.min(100, Math.max(1, Math.floor(input.pageSize ?? 25)));
  const filter: Record<string, unknown> = { authorityId: input.authorityId, jurisdictionCode: input.jurisdictionCode };
  if (input.parentUnitId) filter.parentUnitId = input.parentUnitId;
  if (input.unitType) filter.unitType = input.unitType;
  if (input.status) filter.status = input.status;
  const [items, total] = await Promise.all([
    GovernanceUnit.find(filter).sort({ officialName: 1 }).skip((page - 1) * pageSize).limit(pageSize).select("unitId officialCode officialName unitType parentUnitId status version effectiveAt").lean(),
    GovernanceUnit.countDocuments(filter),
  ]);
  return { items, page, pageSize, total, pages: Math.ceil(total / pageSize) };
}
