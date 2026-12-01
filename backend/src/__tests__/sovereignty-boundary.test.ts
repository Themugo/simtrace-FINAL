import { describe, expect, it } from "vitest";
import {
  assertProviderEnvironmentIsolated,
  assertRuntimePlaneSafety,
  createProviderTelemetryEvent,
} from "../services/law-enforcement/sovereignty/providerBoundary.js";
import {
  validateAuthorityDataPlaneConfig,
} from "../services/law-enforcement/sovereignty/authorityDataPlane.js";
import {
  validateAuthorityObjectKey,
  requireAuthorityStorage,
} from "../services/law-enforcement/sovereignty/authorityObjectStorage.js";

describe("Stage 1 provider boundary", () => {
  it("rejects authority credentials in provider runtime", () => {
    expect(() => assertProviderEnvironmentIsolated({ AUTHORITY_MONGO_URI: "mongodb://secret" } as NodeJS.ProcessEnv)).toThrow();
    expect(() => assertProviderEnvironmentIsolated({ AUTHORITY_MONGO_DATABASE_NAME: "police" } as NodeJS.ProcessEnv)).toThrow();
  });
  it("allows a provider runtime with no authority-only credentials", () => {
    expect(assertRuntimePlaneSafety({ SIMTRACE_RUNTIME_PLANE: "provider" } as NodeJS.ProcessEnv)).toBe("provider");
  });
  it("fails closed for authority runtime until repository cutover", () => {
    expect(() => assertRuntimePlaneSafety({ SIMTRACE_RUNTIME_PLANE: "authority" } as NodeJS.ProcessEnv)).toThrow(/not yet eligible/);
  });
  it("rejects non-allowlisted telemetry attributes", () => {
    expect(() => createProviderTelemetryEvent({
      eventId: "evt_12345678", eventType: "availability", occurredAt: new Date().toISOString(),
      deploymentId: "authority-app", softwareVersion: "1.0.0",
      attributes: { caseReference: "INV-SECRET" } as any,
    })).toThrow(/not allowlisted/);
  });
  it("accepts only content-free operational metrics", () => {
    const event = createProviderTelemetryEvent({
      eventId: "evt_12345678", eventType: "latency", occurredAt: new Date().toISOString(),
      deploymentId: "provider-api", softwareVersion: "1.0.0",
      attributes: { latencyMs: 12, errorCount: 0 },
    });
    expect(event.attributes?.latencyMs).toBe(12);
  });
});

describe("Authority infrastructure contracts", () => {
  it("requires explicit authority MongoDB URI, DB name and TLS", () => {
    expect(() => validateAuthorityDataPlaneConfig({ mongoUri: "mongodb://localhost/db", expectedDatabaseName: "police", tlsRequired: false })).toThrow(/TLS/);
    expect(validateAuthorityDataPlaneConfig({ mongoUri: "mongodb://localhost/db", expectedDatabaseName: "police", tlsRequired: true }).expectedDatabaseName).toBe("police");
  });
  it("rejects path traversal in evidence object keys", () => {
    expect(() => validateAuthorityObjectKey("evidence/../private")).toThrow();
    expect(validateAuthorityObjectKey("evidence/2026/object-123")).toBe("evidence/2026/object-123");
  });
  it("fails closed when authority object storage is not injected", () => {
    expect(() => requireAuthorityStorage(undefined)).toThrow(/not configured/);
  });
});
