import mongoose from "mongoose";
import * as schemas from "./policeInvestigationCase.schema.js";
export * from "./policeInvestigationCase.schema.js";

export const PoliceInvestigationCase = mongoose.models.PoliceInvestigationCase || mongoose.model<schemas.IPoliceInvestigationCase>("PoliceInvestigationCase", schemas.schema);
export const PoliceInvestigationEvent = mongoose.models.PoliceInvestigationEvent || mongoose.model<schemas.IPoliceInvestigationEvent>("PoliceInvestigationEvent", schemas.eventSchema);
