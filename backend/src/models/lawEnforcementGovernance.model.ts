import mongoose from "mongoose";
import * as schemas from "./lawEnforcementGovernance.schema.js";
export * from "./lawEnforcementGovernance.schema.js";

export const GovernmentAdoption = (mongoose.models.GovernmentAdoption as mongoose.Model<schemas.IGovernmentAdoption> | undefined) || mongoose.model<schemas.IGovernmentAdoption>("GovernmentAdoption", schemas.adoptionSchema);
export const GovernanceEvent = (mongoose.models.GovernanceEvent as mongoose.Model<schemas.IGovernanceEvent> | undefined) || mongoose.model<schemas.IGovernanceEvent>("GovernanceEvent", schemas.eventSchema);
export const GovernanceUnit = (mongoose.models.GovernanceUnit as mongoose.Model<schemas.IGovernanceUnit> | undefined) || mongoose.model<schemas.IGovernanceUnit>("GovernanceUnit", schemas.unitSchema);
