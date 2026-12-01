import mongoose from "mongoose";
import * as schemas from "./lawEnforcementGovernance.schema.js";
export * from "./lawEnforcementGovernance.schema.js";

export const GovernmentAdoption = mongoose.models.GovernmentAdoption || mongoose.model<schemas.IGovernmentAdoption>("GovernmentAdoption", schemas.adoptionSchema);
export const GovernanceEvent = mongoose.models.GovernanceEvent || mongoose.model<schemas.IGovernanceEvent>("GovernanceEvent", schemas.eventSchema);
export const GovernanceUnit = mongoose.models.GovernanceUnit || mongoose.model<schemas.IGovernanceUnit>("GovernanceUnit", schemas.unitSchema);
