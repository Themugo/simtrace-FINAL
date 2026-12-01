import { describe, expect, it } from "vitest";
import { validateEnvironment } from "../src/config/environment.js";

const productionBase = {
  NODE_ENV: "production" as const,
  MONGO_URI: "mongodb://simtrace_app:random_uri_safe_password_123456789012@mongo:27017/simtrace?authSource=simtrace",
  JWT_SECRET: "a-production-jwt-secret-that-is-at-least-32-characters-long",
  FRONTEND_URL: "https://app.simtrace.example",
  ALLOWED_ORIGINS: "https://app.simtrace.example",
  POSTGRES_URL: "postgresql://simtrace_app:password@postgres:5432/simtrace?sslmode=require",
};

describe("production environment security requirements", () => {
  it("requires a TLS-protected PostgreSQL commercial ledger", () => {
    expect(() => validateEnvironment({ ...productionBase, POSTGRES_URL: undefined } as NodeJS.ProcessEnv))
      .toThrow("Production requires POSTGRES_URL");
    expect(() => validateEnvironment({ ...productionBase, POSTGRES_URL: "postgresql://user:pass@host/db" } as NodeJS.ProcessEnv))
      .toThrow("must explicitly require TLS");
  });

  it("defaults production to one trusted reverse-proxy hop", () => {
    expect(validateEnvironment(productionBase as NodeJS.ProcessEnv).TRUST_PROXY_HOPS).toBe(1);
  });

  it("allows an explicitly configured bounded proxy hop count", () => {
    expect(validateEnvironment({ ...productionBase, TRUST_PROXY_HOPS: "2" } as NodeJS.ProcessEnv).TRUST_PROXY_HOPS).toBe(2);
    expect(() => validateEnvironment({ ...productionBase, TRUST_PROXY_HOPS: "6" } as NodeJS.ProcessEnv)).toThrow();
  });
});
