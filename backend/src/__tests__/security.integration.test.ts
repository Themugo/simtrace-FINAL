import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";

const app = createApp();

describe("canonical API security boundary", () => {
  it("exposes the public health endpoint", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
  });

  it("requires authentication for intelligence access", async () => {
    const response = await request(app).get("/api/intelligence/search?query=test");
    expect(response.status).toBe(401);
  });

  it("requires authentication for live operations", async () => {
    const response = await request(app).get("/api/live/status");
    expect(response.status).toBe(401);
  });

  it("uses the configured bounded reverse-proxy trust setting", () => {
    expect(app.get("trust proxy")).toBe(0);
  });

  it("sets a restrictive Content Security Policy on API responses", async () => {
    const response = await request(app).get("/api/health");
    expect(response.headers["content-security-policy"]).toContain("default-src 'self'");
  });

  it("rejects an untrusted browser origin", async () => {
    const response = await request(app)
      .get("/api/health")
      .set("Origin", "https://untrusted.example");
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
