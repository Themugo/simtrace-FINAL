import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/config/database.js", () => ({ isDatabaseConnected: () => false }));
vi.mock("../db/index.js", async (importOriginal) => {
  const { userModelStub } = await import("./helpers/persistedSessionAuth.js");
  return { ...(await importOriginal<Record<string, unknown>>()), User: userModelStub };
});
vi.mock("../src/models/userSession.model.js", async () => {
  const { userSessionStub } = await import("./helpers/persistedSessionAuth.js");
  return { UserSession: userSessionStub };
});
import { createApp } from "../src/app.js";
import { env } from "../src/config/environment.js";
import { signSessionToken } from "./helpers/persistedSessionAuth.js";

describe("active modular API authorization", () => {
  const app = createApp();
  // A real, session-backed token for a persisted ordinary account.
  const ordinaryUserToken = signSessionToken({ _id: "ordinary-user", role: "user" });
  // A token that claims super_admin but has no persisted session must never be honoured.
  const sessionlessForgedAdminToken = jwt.sign({ userId: "ordinary-user", role: "super_admin" }, env.JWT_SECRET);


  it("returns a non-sensitive 503 readiness response when the database is unavailable", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(503);
    expect(response.body.errorCode).toBe("DEPENDENCY_UNAVAILABLE");
    expect(response.body.memoryUsage).toBeUndefined();
    expect(response.body.environment).toBeUndefined();
  });

  it.each([
    ["/api/intelligence/search?query=356938035643809", "intelligence search"],
    ["/api/ai/alerts", "AI alerts"],
    ["/api/live/events", "live operations events"],
  ])("requires authentication for %s (%s)", async (path) => {
    const response = await request(app).get(path);
    expect(response.status).toBe(401);
  });

  it.each([
    ["/api/intelligence/search?query=356938035643809", "intelligence search"],
    ["/api/live/events", "live operations events"],
  ])("denies ordinary user role access to %s (%s)", async (path) => {
    const response = await request(app).get(path).set("Authorization", `Bearer ${ordinaryUserToken}`);
    expect(response.status).toBe(403);
  });

  it("serves no data from the retired legacy AI alerts endpoint to an authenticated ordinary user", async () => {
    const response = await request(app).get("/api/ai/alerts").set("Authorization", `Bearer ${ordinaryUserToken}`);
    expect(response.status).toBe(410);
    expect(response.body.errorCode).toBe("LEGACY_AI_ENDPOINT_RETIRED");
    expect(response.body.data).toBeUndefined();
  });

  it("rejects session-less tokens even when they claim an elevated role", async () => {
    const response = await request(app).get("/api/live/events").set("Authorization", `Bearer ${sessionlessForgedAdminToken}`);
    expect(response.status).toBe(401);
  });
});
