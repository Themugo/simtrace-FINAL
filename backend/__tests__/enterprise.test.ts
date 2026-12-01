import { describe, it, expect, vi } from "vitest";
import request from "supertest";

// Readiness: report healthy only when the database is connected; the DB-down
// path (503, no operational detail) is pinned in modular-authorization.test.ts.
vi.mock("../src/config/database.js", () => ({ isDatabaseConnected: () => true }));
// Unknown-account login is resolved against the persisted User model; no account
// exists for the probe identity. Successful login is covered by the DB-backed
// suites (auth.test.ts, tests/auth.integration.test.ts).
vi.mock("../db/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  User: { findOne: async () => null },
}));
import { createApp } from "../src/app.js";

const app = createApp();

describe("Enterprise Backend Foundation Tests", () => {
  it("GET /api/health — returns 200 with a minimal, non-sensitive readiness payload", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("success", true);
    expect(res.body.data).toMatchObject({ status: "healthy", database: "connected", version: "1.0.0" });
    expect(res.body.data).toHaveProperty("uptimeSeconds");
    expect(res.body.data).toHaveProperty("timestamp");
    expect(res.body.data.memoryUsage).toBeUndefined();
    expect(res.body.data.environment).toBeUndefined();
  });

  it("POST /api/auth/login — rejects unknown credentials with a generic 401 and no token", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "invalid-e2e-user@example.invalid", password: "Wrong-E2E-Password-Only" });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Invalid credentials");
    expect(JSON.stringify(res.body)).not.toMatch(/token/i);
  });

  it("GET /api/nonexistent — should trigger standardized 404 error envelope", async () => {
    const res = await request(app).get("/api/nonexistent-route-123");
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty("success", false);
    expect(res.body).toHaveProperty("errorCode", "RESOURCE_NOT_FOUND");
    expect(res.body).toHaveProperty("message");
    expect(res.body).toHaveProperty("timestamp");
    expect(res.body).toHaveProperty("requestId");
  });
});
