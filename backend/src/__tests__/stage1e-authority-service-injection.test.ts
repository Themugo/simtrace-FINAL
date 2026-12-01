import { describe, expect, it, vi } from "vitest";
import { createAuthorityServices } from "../services/law-enforcement/sovereignty/authorityServices.js";

describe("Stage 1E authority service dependency injection", () => {
  it("reads adoption state only through the injected repository and never enables access", async () => {
    const findOne = vi.fn().mockResolvedValue({ state: "ACTIVE", expiresAt: new Date(Date.now() + 60_000) });
    const services = createAuthorityServices({ adoption: { findOne } } as any);
    const result = await services.adoption.getStatus();
    expect(findOne).toHaveBeenCalledOnce();
    expect(result.operationalAccessEnabled).toBe(false);
  });

  it("rejects officer scope when appointment, assignment or role grant is missing", async () => {
    const services = createAuthorityServices({
      officerIdentities: { findOne: vi.fn().mockResolvedValue({ status: "VERIFIED" }) },
      officerAppointments: { findOne: vi.fn().mockResolvedValue(null) },
      officerAssignments: { findOne: vi.fn().mockResolvedValue(null) },
      roleGrants: { findMany: vi.fn().mockResolvedValue([]) },
    } as any);
    await expect(services.officers.resolveActiveScope({ officerId: "o1", authorityId: "a1", unitId: "u1" }))
      .rejects.toThrow("Officer lacks a current appointment");
  });

  it("enforces case command scope using the injected investigation repository", async () => {
    const findOne = vi.fn().mockResolvedValue({ caseId: "c1", assignedUnitId: "u2" });
    const services = createAuthorityServices({ investigationCases: { findOne } } as any);
    await expect(services.investigations.getScopedCase({ caseId: "c1", authorityId: "a1", scopeUnitIds: ["u1"] }))
      .rejects.toThrow("outside the supplied command scope");
    expect(findOne).toHaveBeenCalledOnce();
  });
});
