import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

describe("Stage 1E side-effect-free institutional schema modules", () => {
  beforeEach(() => vi.resetModules());

  it("does not register authority models on the default Mongoose registry during import", async () => {
    const before = new Set(Object.keys(mongoose.models));
    await import("../models/lawEnforcementGovernance.schema.js");
    await import("../models/lawEnforcementOfficer.schema.js");
    await import("../models/policeInvestigationCase.schema.js");
    expect(Object.keys(mongoose.models).sort()).toEqual([...before].sort());
  });

  it("exports schema definitions without opening the default connection", async () => {
    const before = mongoose.connection.readyState;
    const governance = await import("../models/lawEnforcementGovernance.schema.js");
    const officers = await import("../models/lawEnforcementOfficer.schema.js");
    const cases = await import("../models/policeInvestigationCase.schema.js");
    expect(governance.adoptionSchema).toBeDefined();
    expect(officers.identitySchema).toBeDefined();
    expect(cases.schema).toBeDefined();
    expect(mongoose.connection.readyState).toBe(before);
  });
});
