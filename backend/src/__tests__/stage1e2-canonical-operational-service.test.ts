import { describe, expect, it, vi } from "vitest";
import { createAuthorityOperationalServices } from "../services/law-enforcement/sovereignty/authorityOperationalServices.js";

const ref = (kind: "DEVICE" | "INCIDENT") => ({
  version: 1 as const, kind, reference: "A".repeat(43), sourceSystem: "simtrace-core",
  sourceVersion: "v3", issuedAt: new Date(Date.now()-1000).toISOString(),
  expiresAt: new Date(Date.now()+60_000).toISOString(), classification: "RESTRICTED" as const,
  signature: "b".repeat(64),
});

describe("Stage 1E completion canonical authority service", () => {
  it("resolves canonical records only through the injected resolver and scoped case repository", async () => {
    const findOne = vi.fn().mockResolvedValue({
      caseId: "case-1", authorityId: "auth-1", assignedUnitId: "unit-1", assignedOfficerId: "officer-1",
    });
    const resolve = vi.fn()
      .mockResolvedValueOnce({ status: "RESOLVED", attributes: { incidentStatus: "ACTIVE" }, sourceVersion: "v3", correlationId: "i1" })
      .mockResolvedValueOnce({ status: "RESOLVED", attributes: { make: "Example" }, sourceVersion: "v3", correlationId: "d1" });
    const service = createAuthorityOperationalServices({
      repositories: { investigationCases: { findOne } } as any,
      canonicalResolver: { resolve },
      withTransaction: vi.fn(),
    });
    const result = await service.investigations.resolveCaseSources({
      caseId: "case-1", incidentReference: ref("INCIDENT"), deviceReference: ref("DEVICE"), purpose: "DEVICE_RECOVERY",
    }, { userId: "u1", officerId: "officer-1", authorityId: "auth-1", roleCode: "INVESTIGATING_OFFICER", scopeUnitIds: ["unit-1"], assignmentId: "assign-1" });
    expect(findOne).toHaveBeenCalledOnce();
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(result.incident).toEqual({ incidentStatus: "ACTIVE" });
    expect(result.device).toEqual({ make: "Example" });
  });

  it("fails closed when the canonical source reports a revoked reference", async () => {
    const resolve = vi.fn().mockResolvedValue({ status: "REVOKED", reasonCode: "SOURCE_REVOKED", correlationId: "x" });
    const service = createAuthorityOperationalServices({
      repositories: { investigationCases: { findOne: vi.fn().mockResolvedValue({ caseId: "case-1", authorityId: "auth-1", assignedUnitId: "unit-1" }) } } as any,
      canonicalResolver: { resolve },
      withTransaction: vi.fn(),
    });
    await expect(service.investigations.resolveCaseSources({
      caseId: "case-1", incidentReference: ref("INCIDENT"), deviceReference: ref("DEVICE"), purpose: "DEVICE_RECOVERY",
    }, { userId: "u1", officerId: "officer-1", authorityId: "auth-1", roleCode: "INVESTIGATING_OFFICER", scopeUnitIds: ["unit-1"], assignmentId: "assign-1" }))
      .rejects.toThrow("Canonical source resolution failed");
  });
});
