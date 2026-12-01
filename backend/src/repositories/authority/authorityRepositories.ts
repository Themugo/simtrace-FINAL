import type { ClientSession, FilterQuery, Model, UpdateQuery } from "mongoose";
import type { AuthorityModels } from "../../models/authority/authorityModels.js";
import type { IGovernmentAdoption, IGovernanceEvent, IGovernanceUnit } from "../../models/lawEnforcementGovernance.schema.js";
import type {
  IOfficerIdentity, IOfficerInvitation, IOfficerAppointment, IOfficerAssignment,
  ISupervisorRelationship, IOfficerRoleGrant,
} from "../../models/lawEnforcementOfficer.schema.js";
import type { IPoliceInvestigationCase, IPoliceInvestigationEvent } from "../../models/policeInvestigationCase.schema.js";

export interface AuthorityRepository<T> {
  findOne(filter: FilterQuery<T>, session?: ClientSession): Promise<T | null>;
  findById(id: string, session?: ClientSession): Promise<T | null>;
  findMany(filter: FilterQuery<T>, limit?: number, session?: ClientSession, sort?: Record<string, 1 | -1>): Promise<T[]>;
  create(input: Partial<T>, session?: ClientSession): Promise<T>;
  updateOne(filter: FilterQuery<T>, update: UpdateQuery<T>, session?: ClientSession): Promise<boolean>;
}

export type AdoptionRepository = AuthorityRepository<IGovernmentAdoption>;
export type GovernanceHierarchyRepository = AuthorityRepository<IGovernanceUnit>;
export type OfficerIdentityRepository = AuthorityRepository<IOfficerIdentity>;
export type OfficerInvitationRepository = AuthorityRepository<IOfficerInvitation>;
export type OfficerAppointmentRepository = AuthorityRepository<IOfficerAppointment>;
export type OfficerAssignmentRepository = AuthorityRepository<IOfficerAssignment>;
export type SupervisorRelationshipRepository = AuthorityRepository<ISupervisorRelationship>;
export type RoleGrantRepository = AuthorityRepository<IOfficerRoleGrant>;
export type InvestigationCaseRepository = AuthorityRepository<IPoliceInvestigationCase>;
export type InvestigationEventRepository = AuthorityRepository<IPoliceInvestigationEvent>;

function createMongoAuthorityRepository<T>(model: Model<T>): AuthorityRepository<T> {
  return {
    async findOne(filter, session) {
      let query = model.findOne(filter);
      if (session) query = query.session(session);
      return query.lean().exec() as Promise<T | null>;
    },
    async findById(id, session) {
      let query = model.findById(id);
      if (session) query = query.session(session);
      return query.lean().exec() as Promise<T | null>;
    },
    async findMany(filter, limit = 100, session, sort) {
      let query = model.find(filter).sort(sort ?? {}).limit(Math.min(500, Math.max(1, limit)));
      if (session) query = query.session(session);
      return query.lean().exec() as Promise<T[]>;
    },
    async create(input, session) {
      const [created] = await model.create([input], session ? { session } : undefined);
      return created.toObject() as T;
    },
    async updateOne(filter, update, session) {
      const result = await model.updateOne(filter, update, session ? { session, runValidators: true } : { runValidators: true }).exec();
      return result.modifiedCount === 1;
    },
  };
}

export interface AuthorityRepositories {
  adoption: AdoptionRepository;
  governanceEvents: AuthorityRepository<IGovernanceEvent>;
  governanceUnits: GovernanceHierarchyRepository;
  officerIdentities: OfficerIdentityRepository;
  officerInvitations: OfficerInvitationRepository;
  officerAppointments: OfficerAppointmentRepository;
  officerAssignments: OfficerAssignmentRepository;
  supervisorRelationships: SupervisorRelationshipRepository;
  roleGrants: RoleGrantRepository;
  officerBootstrapNonces: AuthorityRepository<any>;
  investigationCases: InvestigationCaseRepository;
  investigationEvents: InvestigationEventRepository;
  evidence: AuthorityRepository<any>;
  evidenceCustodyEvents: AuthorityRepository<any>;
  auditEvents: AuthorityRepository<any>;
  outboxEvents: AuthorityRepository<any>;
  notifications: AuthorityRepository<any>;
}

/** All adapters are constructed from the supplied authority-only model registry. */
export function createAuthorityRepositories(models: AuthorityModels): AuthorityRepositories {
  return {
    adoption: createMongoAuthorityRepository(models.GovernmentAdoption),
    governanceEvents: createMongoAuthorityRepository(models.GovernanceEvent),
    governanceUnits: createMongoAuthorityRepository(models.GovernanceUnit),
    officerIdentities: createMongoAuthorityRepository(models.GovernmentOfficerIdentity),
    officerInvitations: createMongoAuthorityRepository(models.OfficerInvitation),
    officerAppointments: createMongoAuthorityRepository(models.GovernmentOfficerAppointment),
    officerAssignments: createMongoAuthorityRepository(models.GovernmentOfficerAssignment),
    supervisorRelationships: createMongoAuthorityRepository(models.OfficerSupervisorRelationship),
    roleGrants: createMongoAuthorityRepository(models.OfficerRoleGrant),
    officerBootstrapNonces: createMongoAuthorityRepository(models.OfficerBootstrapNonce),
    investigationCases: createMongoAuthorityRepository(models.PoliceInvestigationCase),
    investigationEvents: createMongoAuthorityRepository(models.PoliceInvestigationEvent),
    evidence: createMongoAuthorityRepository(models.AuthorityEvidence),
    evidenceCustodyEvents: createMongoAuthorityRepository(models.AuthorityEvidenceCustodyEvent),
    auditEvents: createMongoAuthorityRepository(models.AuthorityAuditEvent),
    outboxEvents: createMongoAuthorityRepository(models.AuthorityOutboxEvent),
    notifications: createMongoAuthorityRepository(models.AuthorityNotification),
  };
}
