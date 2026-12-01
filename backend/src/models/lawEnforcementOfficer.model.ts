import mongoose from "mongoose";
import * as schemas from "./lawEnforcementOfficer.schema.js";
export * from "./lawEnforcementOfficer.schema.js";

export const GovernmentOfficerIdentity = mongoose.models.GovernmentOfficerIdentity || mongoose.model<schemas.IOfficerIdentity>("GovernmentOfficerIdentity", schemas.identitySchema);
export const OfficerInvitation = mongoose.models.OfficerInvitation || mongoose.model<schemas.IOfficerInvitation>("OfficerInvitation", schemas.invitationSchema);
export const GovernmentOfficerAppointment = mongoose.models.GovernmentOfficerAppointment || mongoose.model<schemas.IOfficerAppointment>("GovernmentOfficerAppointment", schemas.appointmentSchema);
export const GovernmentOfficerAssignment = mongoose.models.GovernmentOfficerAssignment || mongoose.model<schemas.IOfficerAssignment>("GovernmentOfficerAssignment", schemas.assignmentSchema);
export const OfficerSupervisorRelationship = mongoose.models.OfficerSupervisorRelationship || mongoose.model<schemas.ISupervisorRelationship>("OfficerSupervisorRelationship", schemas.supervisorSchema);
export const OfficerRoleGrant = mongoose.models.OfficerRoleGrant || mongoose.model<schemas.IOfficerRoleGrant>("OfficerRoleGrant", schemas.roleGrantSchema);
export const OfficerBootstrapNonce = mongoose.models.OfficerBootstrapNonce || mongoose.model("OfficerBootstrapNonce", schemas.officerBootstrapNonceSchema);
