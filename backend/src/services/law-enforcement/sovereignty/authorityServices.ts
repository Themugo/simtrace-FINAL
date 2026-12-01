import crypto from "node:crypto";
import type { AuthorityRepositories } from "../../../repositories/authority/authorityRepositories.js";

const canonical = (value: unknown) => JSON.stringify(value);
const digest = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

export interface AuthorityOfficerScope {
  userId: string;
  officerId: string;
  authorityId: string;
  scopeUnitIds: string[];
}

/** Service layer whose persistence dependencies are exclusively injected authority repositories. */
export function createAuthorityServices(repositories: AuthorityRepositories) {
  return {
    adoption: {
      async getStatus() {
        const record = await repositories.adoption.findOne({ state: { $nin: ["REVOKED"] } });
        if (!record || record.state !== "ACTIVE" || new Date(record.expiresAt) <= new Date()) {
          return { adoptionStatus: record?.state ?? "AWAITING_GOVERNMENT_ADOPTION", operationalAccessEnabled: false as const };
        }
        return { adoptionStatus: record.state, operationalAccessEnabled: false as const };
      },
      async appendGovernanceEvent(input: { eventType: string; actorId: string; resourceType: string; resourceId: string; payload: unknown }, session?: import("mongoose").ClientSession) {
        const [last] = await repositories.governanceEvents.findMany({}, 1, session, { sequence: -1 });
        const sequence = (last?.sequence ?? 0) + 1;
        const occurredAt = new Date();
        const payloadDigest = digest(canonical(input.payload));
        const previousHash = last?.eventHash ?? "GENESIS";
        const eventHash = digest(canonical({ sequence, eventType: input.eventType, actorId: input.actorId, resourceType: input.resourceType, resourceId: input.resourceId, occurredAt: occurredAt.toISOString(), payloadDigest, previousHash }));
        await repositories.governanceEvents.create({ sequence, eventType: input.eventType, actorId: input.actorId, resourceType: input.resourceType, resourceId: input.resourceId, occurredAt, payloadDigest, previousHash, eventHash }, session);
        return { sequence, eventHash };
      },
    },
    officers: {
      async resolveActiveScope(input: { officerId: string; authorityId: string; unitId: string; now?: Date }) {
        const now = input.now ?? new Date();
        const identity = await repositories.officerIdentities.findOne({ officerId: input.officerId, authorityId: input.authorityId, status: "VERIFIED" });
        if (!identity) throw new Error("Officer identity is not verified.");
        const [appointment, assignment, grants] = await Promise.all([
          repositories.officerAppointments.findOne({ officerId: input.officerId, authorityId: input.authorityId, status: "ACTIVE", effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }),
          repositories.officerAssignments.findOne({ officerId: input.officerId, authorityId: input.authorityId, status: "ACTIVE", unitId: input.unitId, effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }),
          repositories.roleGrants.findMany({ officerId: input.officerId, authorityId: input.authorityId, status: "ACTIVE", effectiveFrom: { $lte: now }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] }, 100),
        ]);
        if (!appointment || !assignment || !grants.some((grant: any) => grant.scopeUnitIds?.includes(input.unitId))) {
          throw new Error("Officer lacks a current appointment, assignment or role grant for this unit.");
        }
        return { identity, appointment, assignment, grants };
      },
    },
    investigations: {
      async getScopedCase(input: { caseId: string; authorityId: string; scopeUnitIds: string[] }) {
        const record = await repositories.investigationCases.findOne({ caseId: input.caseId, authorityId: input.authorityId });
        if (!record) throw new Error("Investigation case not found.");
        if (!input.scopeUnitIds.includes(record.assignedUnitId)) throw new Error("Investigation case is outside the supplied command scope.");
        return record;
      },
    },
  };
}
