import type { Connection, Model, Schema } from "mongoose";
import { createAuthorityOperationalModels, type AuthorityOperationalModels } from "./authorityOperationalModels.js";
import {
  adoptionSchema,
  eventSchema as governanceEventSchema,
  unitSchema,
  type IGovernmentAdoption,
  type IGovernanceEvent,
  type IGovernanceUnit,
} from "../lawEnforcementGovernance.schema.js";
import {
  identitySchema,
  invitationSchema,
  appointmentSchema,
  assignmentSchema,
  supervisorSchema,
  roleGrantSchema,
  officerBootstrapNonceSchema,
  type IOfficerIdentity,
  type IOfficerInvitation,
  type IOfficerAppointment,
  type IOfficerAssignment,
  type ISupervisorRelationship,
  type IOfficerRoleGrant,
} from "../lawEnforcementOfficer.schema.js";
import {
  schema as investigationCaseSchema,
  eventSchema as investigationEventSchema,
  type IPoliceInvestigationCase,
  type IPoliceInvestigationEvent,
} from "../policeInvestigationCase.schema.js";

/** Models owned by the authority database connection. This factory never
 * consults mongoose.models or mongoose.connection and never opens a connection. */
export interface AuthorityModels extends AuthorityOperationalModels {
  GovernmentAdoption: Model<IGovernmentAdoption>;
  GovernanceEvent: Model<IGovernanceEvent>;
  GovernanceUnit: Model<IGovernanceUnit>;
  GovernmentOfficerIdentity: Model<IOfficerIdentity>;
  OfficerInvitation: Model<IOfficerInvitation>;
  GovernmentOfficerAppointment: Model<IOfficerAppointment>;
  GovernmentOfficerAssignment: Model<IOfficerAssignment>;
  OfficerSupervisorRelationship: Model<ISupervisorRelationship>;
  OfficerRoleGrant: Model<IOfficerRoleGrant>;
  OfficerBootstrapNonce: Model<any>;
  PoliceInvestigationCase: Model<IPoliceInvestigationCase>;
  PoliceInvestigationEvent: Model<IPoliceInvestigationEvent>;
}

export function createAuthorityModels(connection: Connection): AuthorityModels {
  if (!connection || connection.readyState !== 1) {
    throw new Error("A connected authority database connection is required to register authority models.");
  }
  const register = <T,>(name: string, schema: Schema): Model<T> => {
    const existing = connection.models[name];
    if (existing && existing.schema !== schema) {
      throw new Error(`Authority model ${name} is already registered with a different schema.`);
    }
    return (existing ?? connection.model(name, schema)) as Model<T>;
  };
  return {
    ...createAuthorityOperationalModels(connection),
    GovernmentAdoption: register<IGovernmentAdoption>("GovernmentAdoption", adoptionSchema),
    GovernanceEvent: register<IGovernanceEvent>("GovernanceEvent", governanceEventSchema),
    GovernanceUnit: register<IGovernanceUnit>("GovernanceUnit", unitSchema),
    GovernmentOfficerIdentity: register<IOfficerIdentity>("GovernmentOfficerIdentity", identitySchema),
    OfficerInvitation: register<IOfficerInvitation>("OfficerInvitation", invitationSchema),
    GovernmentOfficerAppointment: register<IOfficerAppointment>("GovernmentOfficerAppointment", appointmentSchema),
    GovernmentOfficerAssignment: register<IOfficerAssignment>("GovernmentOfficerAssignment", assignmentSchema),
    OfficerSupervisorRelationship: register<ISupervisorRelationship>("OfficerSupervisorRelationship", supervisorSchema),
    OfficerRoleGrant: register<IOfficerRoleGrant>("OfficerRoleGrant", roleGrantSchema),
    OfficerBootstrapNonce: register<any>("OfficerBootstrapNonce", officerBootstrapNonceSchema),
    PoliceInvestigationCase: register<IPoliceInvestigationCase>("PoliceInvestigationCase", investigationCaseSchema),
    PoliceInvestigationEvent: register<IPoliceInvestigationEvent>("PoliceInvestigationEvent", investigationEventSchema),
  };
}
