import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { corsSecurity } from "../src/middleware/security.middleware.js";

describe("CORS allowlist", () => {
  const app = express();
  app.use(corsSecurity);
  app.get("/probe", (_req, res) => res.json({ ok: true }));

  it("allows an explicitly configured development origin", async () => {
    const response = await request(app).get("/probe").set("Origin", "http://localhost:3000");
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
  });

  it("does not reflect arbitrary browser origins", async () => {
    const response = await request(app).get("/probe").set("Origin", "https://attacker.example");
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
