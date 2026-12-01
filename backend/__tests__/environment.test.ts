import { describe, expect, it } from "vitest";
import { validateEnvironment } from "../src/config/environment.js";

const validProductionEnv = {
  NODE_ENV: "production",
  PORT: "4000",
  MONGO_URI: "mongodb+srv://simtrace:example@cluster.example.mongodb.net/simtrace",
  // Production also requires the PostgreSQL commercial ledger over TLS.
  POSTGRES_URL: "postgresql://simtrace:example@db.example.com:5432/simtrace?sslmode=require",
  JWT_SECRET: "a-production-secret-that-is-at-least-32-characters-long",
  DEVICE_IDENTIFIER_HMAC_KEY: "a-separate-device-identifier-hmac-key-32-chars-minimum",
  FRONTEND_URL: "https://simtrace.example.com",
  ALLOWED_ORIGINS: "https://simtrace.example.com,https://www.simtrace.example.com",
};

describe("environment validation", () => {
  it("requires an explicit MongoDB URI and strong JWT secret in production", () => {
    expect(() => validateEnvironment({ NODE_ENV: "production" })).toThrow(/requires POSTGRES_URL/);
    expect(() => validateEnvironment({ NODE_ENV: "production", POSTGRES_URL: validProductionEnv.POSTGRES_URL })).toThrow(/requires DATABASE_URL or MONGO_URI/);
    expect(() => validateEnvironment({ ...validProductionEnv, POSTGRES_URL: "postgresql://u:p@db.example.com/simtrace" })).toThrow(/sslmode/);
    expect(() => validateEnvironment({
      ...validProductionEnv,
      JWT_SECRET: "too-short",
    })).toThrow(/at least 32 characters/);
  });

  it("does not invent a production device identifier HMAC key when one is absent", () => {
    const { DEVICE_IDENTIFIER_HMAC_KEY: _key, ...withoutKey } = validProductionEnv;
    expect(validateEnvironment(withoutKey).DEVICE_IDENTIFIER_HMAC_KEY).toBeUndefined();
  });

  it("rejects non-MongoDB database URLs because the active data layer is Mongoose", () => {
    expect(() => validateEnvironment({
      ...validProductionEnv,
      DATABASE_URL: "postgres://user:pass@db.example.com:5432/simtrace",
      MONGO_URI: undefined,
    })).toThrow(/must be a MongoDB connection URI/);
  });

  it("normalizes configured production origins without adding localhost", () => {
    const env = validateEnvironment(validProductionEnv);
    expect(env.ALLOWED_ORIGINS).toEqual([
      "https://simtrace.example.com",
      "https://www.simtrace.example.com",
    ]);
    expect(env.PORT).toBe(4000);
  });


  it("rejects wildcard or non-HTTP CORS origins", () => {
    expect(() => validateEnvironment({
      ...validProductionEnv,
      ALLOWED_ORIGINS: "*",
    })).toThrow(/Invalid CORS origin/);
    expect(() => validateEnvironment({
      ...validProductionEnv,
      ALLOWED_ORIGINS: "ftp://simtrace.example.com",
    })).toThrow(/must use HTTP or HTTPS/);
  });

  it("provides local-only development defaults", () => {
    const env = validateEnvironment({ NODE_ENV: "development" });
    expect(env.DATABASE_URL).toBe("mongodb://localhost:27017/simtrace");
    expect(env.ALLOWED_ORIGINS).toContain("http://localhost:3000");
    expect(env.JWT_SECRET).toContain("development-only");
  });
});
