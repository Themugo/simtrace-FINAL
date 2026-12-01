import mongoose from "mongoose";
import * as schemas from "./lawEnforcementOfficer.schema.js";
export * from "./lawEnforcementOfficer.schema.js";

export const GovernmentOfficerIdentity = (mongoose.models.GovernmentOfficerIdentity as mongoose.Model<schemas.IOfficerIdentity> | undefined) || mongoose.model<schemas.IOfficerIdentity>("GovernmentOfficerIdentity", schemas.identitySchema);
export const OfficerInvitation = (mongoose.models.OfficerInvitation as mongoose.Model<schemas.IOfficerInvitation> | undefined) || mongoose.model<schemas.IOfficerInvitation>("OfficerInvitation", schemas.invitationSchema);
export const GovernmentOfficerAppointment = (mongoose.models.GovernmentOfficerAppointment as mongoose.Model<schemas.IOfficerAppointment> | undefined) || mongoose.model<schemas.IOfficerAppointment>("GovernmentOfficerAppointment", schemas.appointmentSchema);
export const GovernmentOfficerAssignment = (mongoose.models.GovernmentOfficerAssignment as mongoose.Model<schemas.IOfficerAssignment> | undefined) || mongoose.model<schemas.IOfficerAssignment>("GovernmentOfficerAssignment", schemas.assignmentSchema);
export const OfficerSupervisorRelationship = (mongoose.models.OfficerSupervisorRelationship as mongoose.Model<schemas.ISupervisorRelationship> | undefined) || mongoose.model<schemas.ISupervisorRelationship>("OfficerSupervisorRelationship", schemas.supervisorSchema);
export const OfficerRoleGrant = (mongoose.models.OfficerRoleGrant as mongoose.Model<schemas.IOfficerRoleGrant> | undefined) || mongoose.model<schemas.IOfficerRoleGrant>("OfficerRoleGrant", schemas.roleGrantSchema);
export const OfficerBootstrapNonce: mongoose.Model<Record<string, any>> = mongoose.models.OfficerBootstrapNonce || mongoose.model("OfficerBootstrapNonce", schemas.officerBootstrapNonceSchema);
