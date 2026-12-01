import crypto from "node:crypto";
import type { ClientSession } from "mongoose";
import type { AuthorityRepositories } from "../../../repositories/authority/authorityRepositories.js";
import type { CanonicalOpaqueReference, CanonicalRecordResolver } from "./canonicalReference.js";

export interface AuthorityTransactionRunner {
  <T>(work: (session: ClientSession) => Promise<T>): Promise<T>;
}
export interface AuthorityCaseActor {
  userId: string;
  officerId: string;
  authorityId: string;
  roleCode: string;
  scopeUnitIds: string[];
  assignmentId: string;
}
const id = () => crypto.randomUUID();
const allowedCategories = new Set(["REPORTED_LOST","REPORTED_THEFT","DEVICE_RECOVERY","OWNERSHIP_DISPUTE","DEVICE_FRAUD","OTHER"]);
const allowedPriorities = new Set(["LOW","NORMAL","HIGH","URGENT"]);

function assertActorScope(actor: AuthorityCaseActor, unitId: string) {
  if (!actor.authorityId || !actor.officerId || !actor.assignmentId || !actor.scopeUnitIds.includes(unitId)) {
    throw new Error("A current authority, officer, assignment and command scope are required.");
  }
}
function assertOpaqueReference(ref: CanonicalOpaqueReference, kind: "DEVICE" | "INCIDENT") {
  if (!ref || ref.kind !== kind || !/^[A-Za-z0-9_-]{43}$/.test(ref.reference) || !ref.sourceSystem || !ref.sourceVersion) {
    throw new Error(`A valid authorized opaque ${kind.toLowerCase()} reference is required.`);
  }
}

/**
 * Authority operational service composition. All persistence is supplied through
 * authority repositories; canonical source records are accessed only by resolver.
 * This module intentionally does not activate routes or workers.
 */
export function createAuthorityOperationalServices(input: {
  repositories: AuthorityRepositories;
  canonicalResolver: CanonicalRecordResolver;
  withTransaction: AuthorityTransactionRunner;
}) {
  const { repositories, canonicalResolver, withTransaction } = input;

  return {
    adoption: {
      getStatus: () => repositories.adoption.findOne({ state: { $nin: ["REVOKED"] } }),
    },
    governance: {
      async getActiveUnit(input: { unitId: string; authorityId: string }) {
        return repositories.governanceUnits.findOne({ unitId: input.unitId, authorityId: input.authorityId, status: "ACTIVE" });
      },
      async submitUnit(input: Record<string, unknown> & { unitId: string; authorityId: string; parentUnitId: string; unitType: string; countryCode: string; jurisdictionCode: string; effectiveAt: Date; createdBy: string; }) {
        const authority = await repositories.adoption.findOne({ authorityId: input.authorityId, state: { $in: ["ADOPTION_VERIFIED","APPROVED_FOR_TESTING","TESTING_ONLY","APPROVED_FOR_PRODUCTION","ACTIVE"] } });
        if (!authority) throw new Error("A verified government authority is required.");
        const parent = await repositories.governanceUnits.findOne({ unitId: input.parentUnitId, authorityId: input.authorityId, status: "ACTIVE" });
        if (!parent || parent.countryCode !== input.countryCode || parent.jurisdictionCode !== input.jurisdictionCode) {
          throw new Error("The parent unit is unavailable or outside the jurisdiction.");
        }
        if (new Date(input.effectiveAt) < new Date()) throw new Error("New institutional units cannot be backdated.");
        const existing = await repositories.governanceUnits.findOne({ authorityId: input.authorityId, jurisdictionCode: input.jurisdictionCode, officialCode: input.officialCode });
        if (existing) throw new Error("Official unit code already exists in this jurisdiction.");
        return repositories.governanceUnits.create({ ...input, status: "PENDING_APPROVAL", version: 1 } as any);
      },
    },
    officers: {
      async resolveActiveScope(input: { officerId: string; authorityId: string; unitId: string; now?: Date }) {
        const now = input.now ?? new Date();
        const identity = await repositories.officerIdentities.findOne({ officerId: input.officerId, authorityId: input.authorityId, status: "VERIFIED" });
        const [appointment, assignment, grants] = await Promise.all([
          repositories.officerAppointments.findOne({ officerId: input.officerId, authorityId: input.authorityId, status: "ACTIVE", effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }),
          repositories.officerAssignments.findOne({ officerId: input.officerId, authorityId: input.authorityId, status: "ACTIVE", unitId: input.unitId, effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }),
          repositories.roleGrants.findMany({ officerId: input.officerId, authorityId: input.authorityId, status: "ACTIVE", effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }, 100),
        ]);
        if (!identity || !appointment || !assignment || !grants.some((grant: any) => grant.scopeUnitIds?.includes(input.unitId))) {
          throw new Error("Officer lacks a verified identity, current appointment, assignment or role grant.");
        }
        return { identity, appointment, assignment, grants };
      },
    },
    investigations: {
      async resolveCaseSources(input: {
        caseId: string;
        incidentReference: CanonicalOpaqueReference;
        deviceReference: CanonicalOpaqueReference;
        purpose: string;
      }, actor: AuthorityCaseActor) {
        const record: any = await repositories.investigationCases.findOne({ caseId: input.caseId, authorityId: actor.authorityId });
        if (!record) throw new Error("Investigation case not found.");
        assertActorScope(actor, record.assignedUnitId);
        if (record.assignedOfficerId && record.assignedOfficerId !== actor.officerId &&
          !["NATIONAL_COMMAND_ADMIN","REGIONAL_ADMIN","COUNTY_ADMIN","STATION_COMMANDER","SUPERVISOR"].includes(actor.roleCode)) {
          throw new Error("Investigation case is assigned to another officer.");
        }
        assertOpaqueReference(input.incidentReference, "INCIDENT");
        assertOpaqueReference(input.deviceReference, "DEVICE");
        const purpose = input.purpose?.trim();
        if (!purpose || purpose.length > 500) throw new Error("A specific investigation purpose is required.");
        const requestBase = {
          authorityId: actor.authorityId, caseId: input.caseId, officerId: actor.officerId,
          assignmentId: actor.assignmentId, purpose,
        };
        const [incident, device] = await Promise.all([
          canonicalResolver.resolve({ ...requestBase, reference: input.incidentReference, requestedAttributes: ["incidentClassification","incidentStatus","reportedAt","sourceVersion"] }),
          canonicalResolver.resolve({ ...requestBase, reference: input.deviceReference, requestedAttributes: ["make","model","category","deviceStatus","sourceVersion"] }),
        ]);
        if (incident.status !== "RESOLVED" || device.status !== "RESOLVED") {
          throw new Error(`Canonical source resolution failed: incident=${incident.status}; device=${device.status}.`);
        }
        if (incident.sourceVersion !== input.incidentReference.sourceVersion || device.sourceVersion !== input.deviceReference.sourceVersion) {
          throw new Error("Canonical source version changed; refresh and re-authorize the references.");
        }
        return {
          incident: incident.attributes,
          device: device.attributes,
          verifiedAt: new Date().toISOString(),
          correlationIds: [incident.correlationId, device.correlationId],
        };
      },
      async getCase(caseId: string, actor: AuthorityCaseActor) {
        const record: any = await repositories.investigationCases.findOne({ caseId, authorityId: actor.authorityId });
        if (!record) throw new Error("Investigation case not found.");
        if (!actor.scopeUnitIds.includes(record.assignedUnitId)) throw new Error("Investigation case is outside the officer's authorized command scope.");
        // Canonical source data is not fetched by ObjectId/populate. A separately
        // authorized resolver request is required for every disclosure.
        return { ...record, sourceIncidentId: undefined, canonicalDeviceId: undefined };
      },
    },
  };
}
