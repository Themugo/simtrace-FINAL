import { describe, it, expect } from "vitest";
import { GuardianService } from "../services/guardian.service";

describe("Legacy guardian demonstration adapter", () => {
  it("does not expose fabricated users, devices, locations or alerts", () => {
    expect(GuardianService.getSystemUsers()).toEqual([]);
    expect(GuardianService.searchSystemUsers("Sarah")).toEqual([]);
    expect(GuardianService.getGuardiansForOwner("any-user")).toEqual([]);
    expect(GuardianService.getPanicAlerts()).toEqual([]);
    expect(GuardianService.getDeviceIncidentReports()).toEqual([]);
    expect(GuardianService.getMinorDevices()).toEqual([]);
  });

  it("fails closed when a caller attempts a legacy in-memory mutation", () => {
    expect(() => GuardianService.triggerPanicButton("owner", "name", "imei")).toThrow(/legacy demonstration service is disabled/i);
    expect(() => GuardianService.addGuardianFromSystemUser("owner", "fake-user", "PARENT")).toThrow(/authenticated SIMTRACE family-safety API/i);
  });
});
