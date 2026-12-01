import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/config/database.js", () => ({ isDatabaseConnected: () => false }));
import { createApp } from "../src/app.js";
import { env } from "../src/config/environment.js";

describe("active modular API authorization", () => {
  const app = createApp();
  const ordinaryUserToken = jwt.sign({ userId: "ordinary-user", role: "user" }, env.JWT_SECRET);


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
    ["/api/ai/alerts", "AI alerts"],
    ["/api/live/events", "live operations events"],
  ])("denies ordinary user role access to %s (%s)", async (path) => {
    const response = await request(app).get(path).set("Authorization", `Bearer ${ordinaryUserToken}`);
    expect(response.status).toBe(403);
  });
});
